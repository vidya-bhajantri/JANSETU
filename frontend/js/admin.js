import {
  apiRequest,
  escapeHtml,
  formatDateOnly,
  formatDateTime,
  formatDeadlineCountdown,
  getDefaultFutureDatetimeLocal,
  getInitials,
  initNotificationDrawer,
  initSidebarAndDrawer,
  logoutUser,
  renderPhotosGrid,
  renderProgressTracker,
  renderStatusText,
  requireRole,
  showToast,
} from './api.js';

let currentUser = null;
let allComplaints = [];
let workersList = [];
let overdueList = [];
let penaltiesList = [];
let notifController = null;
const chartInstances = {};

function switchView(viewName) {
  document.querySelectorAll('.view-panel').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.sidebar-link').forEach((b) => b.classList.remove('active'));
  document.getElementById(`view-${viewName}`)?.classList.add('active');
  document.querySelector(`.sidebar-link[data-view="${viewName}"]`)?.classList.add('active');

  const names = {
    analytics: 'Reports & Analytics',
    'all-complaints': 'All Complaints',
    'pending-approval': 'Pending Approval',
    'active-assignments': 'Active Assignments',
    'overdue-complaints': 'Overdue Complaints',
    'fine-review': 'Fine Review (Worker Accountability)',
    'worker-management': 'Worker Management',
  };
  document.getElementById('topbar-section-name').textContent = names[viewName] || 'Administration';
  document.getElementById('dashboard-sidebar')?.classList.remove('mobile-open');
}

function openModal(title, html) {
  document.getElementById('admin-modal-title').textContent = title;
  document.getElementById('admin-modal-body').innerHTML = html;
  document.getElementById('admin-modal-backdrop').classList.add('open');
}

function closeModal() {
  document.getElementById('admin-modal-backdrop').classList.remove('open');
}

function destroyChart(key) {
  if (chartInstances[key]) {
    chartInstances[key].destroy();
    delete chartInstances[key];
  }
}

function renderCharts(analytics) {
  if (typeof window.Chart === 'undefined') return;
  const Chart = window.Chart;
  const palette = ['#142B4A', '#2563EB', '#0D9488', '#D97706', '#DC2626', '#4F46E5', '#0284C7', '#475569'];

  // 1. Complaints by Category
  destroyChart('category');
  const catCtx = document.getElementById('chart-category');
  if (catCtx) {
    const items = analytics.complaintsByCategory || [];
    chartInstances.category = new Chart(catCtx, {
      type: 'bar',
      data: {
        labels: items.map((i) => i.category),
        datasets: [
          {
            label: 'Complaints',
            data: items.map((i) => i.count),
            backgroundColor: '#2563EB',
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }

  // 2. Monthly Trends
  destroyChart('monthly');
  const monthCtx = document.getElementById('chart-monthly');
  if (monthCtx) {
    const m = analytics.monthlyTrends || [];
    chartInstances.monthly = new Chart(monthCtx, {
      type: 'line',
      data: {
        labels: m.map((x) => x.label),
        datasets: [
          {
            label: 'Submitted',
            data: m.map((x) => x.submitted),
            borderColor: '#142B4A',
            backgroundColor: 'rgba(20,43,74,0.1)',
            tension: 0.25,
            fill: true,
          },
          {
            label: 'Resolved',
            data: m.map((x) => x.resolved),
            borderColor: '#15803D',
            backgroundColor: 'transparent',
            tension: 0.25,
          },
          {
            label: 'Overdue',
            data: m.map((x) => x.overdue),
            borderColor: '#DC2626',
            backgroundColor: 'transparent',
            tension: 0.25,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }

  // 3. Status Distribution
  destroyChart('status');
  const statusCtx = document.getElementById('chart-status');
  if (statusCtx) {
    const items = analytics.statusDistribution || [];
    chartInstances.status = new Chart(statusCtx, {
      type: 'doughnut',
      data: {
        labels: items.map((i) => i.status.replace(/_/g, ' ')),
        datasets: [
          {
            data: items.map((i) => i.count),
            backgroundColor: items.map((i, idx) => {
              if (i.status === 'OVERDUE') return '#DC2626';
              if (i.status === 'RESOLVED') return '#15803D';
              if (i.status === 'IN_PROGRESS') return '#0D9488';
              if (i.status === 'SUBMITTED') return '#D97706';
              return palette[idx % palette.length];
            }),
            borderWidth: 2,
            borderColor: '#FFFFFF',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'right' } },
      },
    });
  }

  // 4. Location-Wise Complaints
  destroyChart('location');
  const locCtx = document.getElementById('chart-location');
  if (locCtx) {
    const items = analytics.locationWiseComplaints || [];
    chartInstances.location = new Chart(locCtx, {
      type: 'bar',
      data: {
        labels: items.map((i) => i.city),
        datasets: [
          {
            label: 'Complaints',
            data: items.map((i) => i.count),
            backgroundColor: '#0D9488',
            borderRadius: 5,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }
}

function renderAllComplaintsTable(list) {
  const tbody = document.getElementById('admin-all-tbody');
  if (!tbody) return;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><h3>No complaints match your filters</h3><p>Adjust search or filter criteria to inspect municipal complaints.</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map((c) => {
      const worker = c.acceptedBy || c.assignedWorker;
      const timer = formatDeadlineCountdown(c.expectedCompletion, c.status);
      return `
        <tr>
          <td class="mono" style="font-weight:600;color:var(--navy);">${escapeHtml(c.complaintId)}</td>
          <td>
            <div style="font-weight:600;color:var(--navy);">${escapeHtml(c.title)}</div>
            <div class="meta-inline" style="margin-top:2px;">
              <span>${escapeHtml(c.location)}</span>
              <span class="meta-sep">·</span>
              <span>${escapeHtml(c.city)}, ${escapeHtml(c.district)}</span>
            </div>
          </td>
          <td>
            <div>${escapeHtml(c.category)}</div>
            <div style="font-size:0.78rem;color:var(--ink-muted);">Priority: <strong>${escapeHtml(c.priority)}</strong></div>
          </td>
          <td class="mono">${escapeHtml(formatDateOnly(c.createdAt))}</td>
          <td>${renderStatusText(c.status)}</td>
          <td>
            <div>${worker ? escapeHtml(worker.name) : '<span style="color:var(--ink-muted);">Unassigned</span>'}</div>
            ${
              c.expectedCompletion
                ? `<div style="font-size:0.76rem;color:${timer.overdue ? 'var(--red)' : 'var(--ink-muted)'};">${escapeHtml(timer.label)}</div>`
                : ''
            }
          </td>
          <td>
            <div class="action-row">
              ${['SUBMITTED', 'UNDER_REVIEW'].includes(c.status) ? `<button type="button" class="btn btn-primary btn-sm" data-review-id="${escapeHtml(c._id)}">Review</button>` : ''}
              ${['APPROVED', 'ASSIGNED'].includes(c.status) ? `<button type="button" class="btn btn-teal btn-sm" data-assign-id="${escapeHtml(c._id)}">${c.assignedWorker ? 'Reassign' : 'Assign'}</button>` : ''}
              ${c.status === 'COMPLETED' ? `<button type="button" class="btn btn-navy btn-sm" data-verify-id="${escapeHtml(c._id)}">Verify Work</button>` : ''}
              <button type="button" class="btn btn-outline btn-sm" data-detail-id="${escapeHtml(c._id)}">Details</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  bindComplaintActions(tbody);
}

function renderPendingApprovalTable() {
  const tbody = document.getElementById('admin-pending-tbody');
  if (!tbody) return;
  const pending = allComplaints.filter((c) => ['SUBMITTED', 'UNDER_REVIEW'].includes(c.status));
  document.getElementById('nav-pending-count').textContent = String(pending.length);

  if (pending.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><h3>No complaints awaiting approval</h3><p>All incoming citizen complaints have been reviewed.</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = pending
    .map(
      (c) => `
      <tr>
        <td class="mono" style="font-weight:600;color:var(--navy);">${escapeHtml(c.complaintId)}</td>
        <td>
          <div style="font-weight:600;">${escapeHtml(c.title)}</div>
          <div style="font-size:0.8rem;color:var(--ink-muted);">By ${escapeHtml(c.citizenId?.name || 'Citizen')}</div>
        </td>
        <td>${escapeHtml(c.category)}</td>
        <td>${escapeHtml(c.location)}, ${escapeHtml(c.city)}</td>
        <td class="mono">${escapeHtml(formatDateTime(c.createdAt))}</td>
        <td>${renderStatusText(c.status)}</td>
        <td>
          <div class="action-row">
            <button type="button" class="btn btn-primary btn-sm" data-review-id="${escapeHtml(c._id)}">Approve / Reject</button>
            <button type="button" class="btn btn-outline btn-sm" data-detail-id="${escapeHtml(c._id)}">Inspect</button>
          </div>
        </td>
      </tr>
    `
    )
    .join('');

  bindComplaintActions(tbody);
}

function renderActiveAssignmentsTable() {
  const tbody = document.getElementById('admin-active-tbody');
  if (!tbody) return;
  const active = allComplaints.filter((c) =>
    ['APPROVED', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED'].includes(c.status)
  );
  document.getElementById('nav-active-count').textContent = String(active.length);

  if (active.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><h3>No active or dispatch-ready assignments</h3></div></td></tr>`;
    return;
  }

  tbody.innerHTML = active
    .map((c) => {
      const worker = c.acceptedBy || c.assignedWorker;
      const timer = formatDeadlineCountdown(c.expectedCompletion, c.status);
      return `
        <tr>
          <td class="mono" style="font-weight:600;color:var(--navy);">${escapeHtml(c.complaintId)}</td>
          <td>
            <div style="font-weight:600;">${escapeHtml(c.title)}</div>
            <div class="meta-inline"><span>${escapeHtml(c.category)}</span><span class="meta-sep">·</span><span>Priority: ${escapeHtml(c.priority)}</span></div>
          </td>
          <td>${renderStatusText(c.status)}</td>
          <td>${worker ? `${escapeHtml(worker.name)} <div style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(worker.department || '')}</div>` : '<span style="color:var(--amber);font-weight:600;">Needs Worker Assignment</span>'}</td>
          <td>
            ${c.expectedCompletion ? `<div class="mono" style="font-size:0.8125rem;">${escapeHtml(formatDateTime(c.expectedCompletion))}</div><div style="font-size:0.76rem;color:${timer.overdue ? 'var(--red)' : 'var(--teal)'};">${escapeHtml(timer.label)}</div>` : '<span style="color:var(--ink-muted);">Pending acceptance</span>'}
          </td>
          <td>
            <div class="action-row">
              ${['APPROVED', 'ASSIGNED'].includes(c.status) ? `<button type="button" class="btn btn-teal btn-sm" data-assign-id="${escapeHtml(c._id)}">${c.assignedWorker ? 'Reassign' : 'Assign Worker'}</button>` : ''}
              ${c.status === 'COMPLETED' ? `<button type="button" class="btn btn-navy btn-sm" data-verify-id="${escapeHtml(c._id)}">Verify Resolution</button>` : ''}
              <button type="button" class="btn btn-outline btn-sm" data-detail-id="${escapeHtml(c._id)}">Details</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  bindComplaintActions(tbody);
}

function renderOverdueTable() {
  const tbody = document.getElementById('admin-overdue-tbody');
  if (!tbody) return;
  document.getElementById('nav-overdue-count').textContent = String(overdueList.length);

  if (overdueList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><h3>Zero overdue complaints</h3><p>All active field assignments are within their committed UTC completion deadlines.</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = overdueList
    .map((c) => {
      const worker = c.acceptedBy || c.assignedWorker;
      const timer = formatDeadlineCountdown(c.expectedCompletion, c.status);
      return `
        <tr>
          <td class="mono" style="font-weight:700;color:var(--red);">${escapeHtml(c.complaintId)}</td>
          <td>
            <div style="font-weight:600;">${escapeHtml(c.title)}</div>
            <div class="meta-inline"><span>${escapeHtml(c.category)}</span><span class="meta-sep">·</span><span>Priority: ${escapeHtml(c.priority)}</span></div>
          </td>
          <td>${worker ? `${escapeHtml(worker.name)}<div style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(worker.email)}</div>` : '—'}</td>
          <td class="mono">${escapeHtml(formatDateTime(c.expectedCompletion))}</td>
          <td>
            <div class="mono" style="font-size:0.8125rem;">${escapeHtml(formatDateTime(c.overdueAt))}</div>
            <div style="font-size:0.78rem;color:var(--red);font-weight:600;">${escapeHtml(timer.label)}</div>
          </td>
          <td>${c.penaltyCase ? renderStatusText(c.penaltyCase.status) : '<span style="color:var(--ink-muted);">Pending sync</span>'}</td>
          <td>
            <div class="action-row">
              ${c.penaltyCase ? `<button type="button" class="btn btn-danger btn-sm" data-review-penalty="${escapeHtml(c.penaltyCase._id)}">Review Case</button>` : ''}
              <button type="button" class="btn btn-outline btn-sm" data-detail-id="${escapeHtml(c._id)}">Details</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  bindComplaintActions(tbody);
  tbody.querySelectorAll('[data-review-penalty]').forEach((btn) => {
    btn.addEventListener('click', () => openPenaltyReviewModal(btn.getAttribute('data-review-penalty')));
  });
}

function renderPenaltiesSection() {
  const container = document.getElementById('admin-penalties-container');
  if (!container) return;
  const filter = document.getElementById('fine-status-filter')?.value || 'ALL';
  const openCount = penaltiesList.filter((p) =>
    ['PENDING_REVIEW', 'EXPLANATION_SUBMITTED', 'MORE_INFO_REQUESTED'].includes(p.status)
  ).length;
  document.getElementById('nav-fine-count').textContent = String(openCount);

  const filtered = penaltiesList.filter((p) => {
    if (filter === 'ALL') return true;
    if (filter === 'OPEN') return ['PENDING_REVIEW', 'EXPLANATION_SUBMITTED', 'MORE_INFO_REQUESTED'].includes(p.status);
    return p.status === filter;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state"><h3>No accountability review cases in this filter</h3><p>Overdue assignments automatically create pending fine-review cases here.</p></div>`;
    return;
  }

  container.innerHTML = filtered
    .map((p) => {
      const comp = p.complaintId || {};
      const worker = p.workerId || {};
      const isFinalized = ['FINE_APPROVED', 'FINE_REJECTED', 'CLOSED_NO_FINE'].includes(p.status);
      return `
        <div style="padding:20px 0;border-top:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;">
            <div>
              <div class="meta-inline">
                <span class="mono" style="font-weight:700;color:var(--navy);">${escapeHtml(comp.complaintId || 'N/A')}</span>
                <span class="meta-sep">·</span>
                <span>Worker: <strong>${escapeHtml(worker.name || 'Unknown')}</strong> (${escapeHtml(worker.department || 'Field Ops')})</span>
                <span class="meta-sep">·</span>
                <span style="color:var(--red);font-weight:600;">Overdue: ${escapeHtml(p.overdueDuration || 'Exceeded')}</span>
                <span class="meta-sep">·</span>
                <span class="mono">Proposed Fine: INR ${escapeHtml(p.proposedFine)}</span>
              </div>
              <h3 style="font-size:1.05rem;margin-top:6px;">${escapeHtml(comp.title || 'Overdue Complaint')}</h3>
            </div>
            <div>${renderStatusText(p.status)}</div>
          </div>

          <div class="detail-kv-grid" style="margin-top:12px;margin-bottom:12px;">
            <div>
              <div class="detail-kv-label">Worker Accepted On</div>
              <div class="detail-kv-value mono">${escapeHtml(formatDateTime(p.acceptanceTimestamp))}</div>
            </div>
            <div>
              <div class="detail-kv-label">Original Committed Deadline</div>
              <div class="detail-kv-value mono">${escapeHtml(formatDateTime(p.originalDeadline))}</div>
            </div>
          </div>

          <div style="margin-bottom:12px;">
            <div class="detail-kv-label">Worker Explanation &amp; Supporting Evidence</div>
            <p style="font-size:0.88rem;margin-top:3px;color:${p.reason ? 'var(--ink)' : 'var(--ink-muted)'};">
              ${p.reason ? escapeHtml(p.reason) : 'No explanation submitted by the worker yet.'}
            </p>
            ${p.extensionRequested && p.requestedNewDeadline ? `<div style="margin-top:4px;font-size:0.82rem;color:var(--blue);font-weight:600;">Worker requested extension until <span class="mono">${escapeHtml(formatDateTime(p.requestedNewDeadline))}</span></div>` : ''}
            ${renderPhotosGrid(p.supportingEvidence)}
          </div>

          ${
            p.adminDecision
              ? `<div class="alert ${p.status === 'FINE_APPROVED' ? 'alert-error' : 'alert-success'}" style="margin-bottom:12px;">
                  <strong>Decision by ${escapeHtml(p.reviewedBy?.name || 'Admin')} (${escapeHtml(formatDateTime(p.reviewedAt))}):</strong>
                  ${p.status === 'FINE_APPROVED' ? ` <span class="mono">Approved Fine: INR ${escapeHtml(p.approvedFine)}</span> — ` : ' '}
                  ${escapeHtml(p.adminDecision)}
                  ${p.adminFindings ? `<div style="margin-top:4px;font-size:0.84rem;">Findings: ${escapeHtml(p.adminFindings)}</div>` : ''}
                </div>`
              : ''
          }

          <div class="action-row">
            ${!isFinalized ? `<button type="button" class="btn btn-navy btn-sm" data-review-penalty="${escapeHtml(p._id)}">Record Admin Decision</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-audit-penalty="${escapeHtml(p._id)}">View Audit History (${(p.auditTrail || []).length})</button>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-review-penalty]').forEach((btn) => {
    btn.addEventListener('click', () => openPenaltyReviewModal(btn.getAttribute('data-review-penalty')));
  });
  container.querySelectorAll('[data-audit-penalty]').forEach((btn) => {
    btn.addEventListener('click', () => openPenaltyAuditModal(btn.getAttribute('data-audit-penalty')));
  });
}

function renderWorkersTables() {
  document.getElementById('nav-worker-count').textContent = String(workersList.length);
  const tbody = document.getElementById('admin-workers-tbody');
  const perfBody = document.getElementById('analytics-worker-tbody');

  if (tbody) {
    if (workersList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state"><h3>No field workers registered</h3><p>Use the form above to provision authorized field worker accounts.</p></div></td></tr>`;
    } else {
      tbody.innerHTML = workersList
        .map((w) => {
          const m = w.metrics || {};
          return `
            <tr>
              <td>
                <div style="font-weight:600;color:var(--navy);">${escapeHtml(w.name)}</div>
                <div class="meta-inline"><span>${escapeHtml(w.email)}</span>${w.phone ? `<span class="meta-sep">·</span><span class="mono">${escapeHtml(w.phone)}</span>` : ''}</div>
              </td>
              <td>${escapeHtml(w.department || 'Field Operations')}</td>
              <td><span class="status-text ${w.isActive ? 'status-RESOLVED' : 'status-REJECTED'}">${w.isActive ? 'Active' : 'Inactive'}</span></td>
              <td class="num-col mono">${m.totalAssignments ?? 0}</td>
              <td class="num-col mono">${m.activeAssignments ?? 0}</td>
              <td class="num-col mono">${m.resolvedCount ?? 0}</td>
              <td class="num-col mono" style="color:${(m.overdueCount || 0) > 0 ? 'var(--red)' : 'inherit'};font-weight:${(m.overdueCount || 0) > 0 ? '700' : '400'};">${m.overdueCount ?? 0}</td>
              <td class="num-col mono">${m.onTimeRate ?? 100}%</td>
              <td class="num-col mono">INR ${m.approvedFines ?? 0}</td>
              <td>
                <button type="button" class="btn btn-outline btn-sm" data-toggle-worker="${escapeHtml(w._id)}">${w.isActive ? 'Deactivate' : 'Activate'}</button>
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-toggle-worker]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const res = await apiRequest(`/admin/workers/${encodeURIComponent(btn.getAttribute('data-toggle-worker'))}/toggle`, {
              method: 'PUT',
            });
            showToast(res.message, 'success');
            await loadAllAdminData();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    }
  }

  if (perfBody) {
    perfBody.innerHTML = workersList
      .map((w) => {
        const m = w.metrics || {};
        return `
          <tr>
            <td style="font-weight:600;">${escapeHtml(w.name)}</td>
            <td>${escapeHtml(w.department || 'Field Operations')}</td>
            <td class="num-col mono">${m.totalAssignments ?? 0}</td>
            <td class="num-col mono">${m.activeAssignments ?? 0}</td>
            <td class="num-col mono">${m.completedCount ?? 0}</td>
            <td class="num-col mono" style="color:${(m.overdueCount || 0) > 0 ? 'var(--red)' : 'inherit'};">${m.overdueCount ?? 0}</td>
            <td class="num-col mono">${m.onTimeRate ?? 100}%</td>
          </tr>
        `;
      })
      .join('');
  }
}

function renderActivityFeed(history) {
  const feed = document.getElementById('admin-activity-feed');
  if (!feed) return;
  if (!history || history.length === 0) {
    feed.innerHTML = '<div class="empty-state"><p>No activity recorded yet.</p></div>';
    return;
  }
  feed.innerHTML = history
    .map(
      (h) => `
      <div class="timeline-row">
        <div class="meta-inline">
          <span class="mono" style="font-weight:700;color:var(--navy);">${escapeHtml(h.complaintCode || 'CASE')}</span>
          <span class="meta-sep">·</span>
          ${renderStatusText(h.newStatus)}
          <span class="meta-sep">·</span>
          <span>${escapeHtml(h.updatedBy?.name || h.actorRole || 'System')}</span>
          <span class="meta-sep">·</span>
          <span class="mono">${escapeHtml(formatDateTime(h.timestamp))}</span>
        </div>
        ${h.remarks ? `<p style="font-size:0.85rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(h.remarks)}</p>` : ''}
      </div>
    `
    )
    .join('');
}

function bindComplaintActions(root) {
  root.querySelectorAll('[data-review-id]').forEach((btn) => {
    btn.addEventListener('click', () => openStatusReviewModal(btn.getAttribute('data-review-id')));
  });
  root.querySelectorAll('[data-assign-id]').forEach((btn) => {
    btn.addEventListener('click', () => openAssignWorkerModal(btn.getAttribute('data-assign-id')));
  });
  root.querySelectorAll('[data-verify-id]').forEach((btn) => {
    btn.addEventListener('click', () => openVerifyModal(btn.getAttribute('data-verify-id')));
  });
  root.querySelectorAll('[data-detail-id]').forEach((btn) => {
    btn.addEventListener('click', () => openComplaintDetailModal(btn.getAttribute('data-detail-id')));
  });
}

function openStatusReviewModal(id) {
  const c = allComplaints.find((x) => x._id === id);
  if (!c) return;
  openModal(
    `Review Complaint · ${c.complaintId}`,
    `
    <div style="margin-bottom:16px;">
      <h3 style="font-size:1.05rem;">${escapeHtml(c.title)}</h3>
      <p style="font-size:0.88rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(c.description)}</p>
      <div class="meta-inline" style="margin-top:6px;">
        <span>${escapeHtml(c.category)}</span><span class="meta-sep">·</span><span>${escapeHtml(c.location)}, ${escapeHtml(c.city)}</span>
      </div>
    </div>
    <form id="admin-status-form">
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="rev-status">Review Decision</label>
          <select class="form-control" id="rev-status" required>
            <option value="APPROVED">Approve Complaint</option>
            <option value="UNDER_REVIEW">Mark Under Review</option>
            <option value="REJECTED">Reject Complaint</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="rev-priority">Priority Level</label>
          <select class="form-control" id="rev-priority">
            <option value="Low" ${c.priority === 'Low' ? 'selected' : ''}>Low</option>
            <option value="Medium" ${c.priority === 'Medium' ? 'selected' : ''}>Medium</option>
            <option value="High" ${c.priority === 'High' ? 'selected' : ''}>High</option>
            <option value="Urgent" ${c.priority === 'Urgent' ? 'selected' : ''}>Urgent</option>
          </select>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="rev-remarks">Remarks / Reason (Required if Rejecting)</label>
        <textarea class="form-control" id="rev-remarks" placeholder="Enter administrative review notes or rejection rationale..."></textarea>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary" id="rev-save-btn">Save Decision</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('admin-status-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('rev-save-btn');
    btn.disabled = true;
    try {
      const res = await apiRequest(`/complaints/${encodeURIComponent(id)}/status`, {
        method: 'PUT',
        body: {
          status: document.getElementById('rev-status').value,
          priority: document.getElementById('rev-priority').value,
          remarks: document.getElementById('rev-remarks').value.trim(),
        },
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function openAssignWorkerModal(id) {
  const c = allComplaints.find((x) => x._id === id);
  if (!c) return;
  const activeWorkers = workersList.filter((w) => w.isActive);
  openModal(
    `Assign Field Worker · ${c.complaintId}`,
    `
    <p style="font-size:0.9rem;color:var(--ink-secondary);margin-bottom:14px;">
      Dispatch <strong>${escapeHtml(c.title)}</strong> (${escapeHtml(c.category)}) to an active municipal field worker.
    </p>
    <form id="admin-assign-form">
      <div class="form-group">
        <label class="form-label" for="asgn-worker">Select Field Worker</label>
        <select class="form-control" id="asgn-worker" required>
          <option value="">Choose an active field worker...</option>
          ${activeWorkers
            .map(
              (w) =>
                `<option value="${escapeHtml(w._id)}" ${c.assignedWorker?._id === w._id ? 'selected' : ''}>${escapeHtml(w.name)} — ${escapeHtml(w.department || 'Field Ops')} (Active: ${w.metrics?.activeAssignments ?? 0})</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="asgn-priority">Priority Level</label>
        <select class="form-control" id="asgn-priority">
          <option value="Low" ${c.priority === 'Low' ? 'selected' : ''}>Low</option>
          <option value="Medium" ${c.priority === 'Medium' ? 'selected' : ''}>Medium</option>
          <option value="High" ${c.priority === 'High' ? 'selected' : ''}>High</option>
          <option value="Urgent" ${c.priority === 'Urgent' ? 'selected' : ''}>Urgent</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="asgn-remarks">Dispatch Instructions (Optional)</label>
        <textarea class="form-control" id="asgn-remarks" placeholder="Special site access notes, required tools, or urgency instructions..."></textarea>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-teal" id="asgn-save-btn">Assign Worker</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('admin-assign-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('asgn-save-btn');
    btn.disabled = true;
    try {
      const res = await apiRequest(`/complaints/${encodeURIComponent(id)}/assign`, {
        method: 'PUT',
        body: {
          workerId: document.getElementById('asgn-worker').value,
          priority: document.getElementById('asgn-priority').value,
          remarks: document.getElementById('asgn-remarks').value.trim(),
        },
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function openVerifyModal(id) {
  const c = allComplaints.find((x) => x._id === id);
  if (!c) return;
  openModal(
    `Verify Completed Work · ${c.complaintId}`,
    `
    <div style="margin-bottom:16px;">
      <div class="detail-kv-label">Submitted Resolution Report</div>
      <p style="margin-top:4px;font-size:0.9rem;">${escapeHtml(c.resolutionReport || 'No report text')}</p>
      <div class="meta-inline" style="margin-top:6px;">
        <span>Completed At: <strong class="mono">${escapeHtml(formatDateTime(c.completedAt))}</strong></span>
      </div>
      ${renderPhotosGrid(c.completionImages)}
    </div>
    <form id="admin-verify-form">
      <div class="form-group">
        <label class="form-label" for="ver-decision">Verification Outcome</label>
        <select class="form-control" id="ver-decision" required>
          <option value="APPROVE">Verify &amp; Mark Final RESOLVED</option>
          <option value="REWORK">Send Back to Worker for Further Work</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="ver-remarks">Verification Findings / Rework Remarks</label>
        <textarea class="form-control" id="ver-remarks" placeholder="Document inspection notes or specific rework requirements..."></textarea>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-navy" id="ver-save-btn">Submit Verification</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('admin-verify-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('ver-save-btn');
    btn.disabled = true;
    try {
      const res = await apiRequest(`/complaints/${encodeURIComponent(id)}/verify`, {
        method: 'PUT',
        body: {
          decision: document.getElementById('ver-decision').value,
          remarks: document.getElementById('ver-remarks').value.trim(),
        },
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function openPenaltyReviewModal(penaltyId) {
  const p = penaltiesList.find((x) => x._id === penaltyId);
  if (!p) return;
  const comp = p.complaintId || {};
  const worker = p.workerId || {};

  openModal(
    `Accountability Review · ${comp.complaintId || ''}`,
    `
    <div class="detail-kv-grid">
      <div>
        <div class="detail-kv-label">Responsible Field Worker</div>
        <div class="detail-kv-value"><strong>${escapeHtml(worker.name || 'Worker')}</strong> (${escapeHtml(worker.department || '')})</div>
      </div>
      <div>
        <div class="detail-kv-label">Overdue Duration</div>
        <div class="detail-kv-value" style="color:var(--red);font-weight:700;">${escapeHtml(p.overdueDuration || 'Exceeded')}</div>
      </div>
      <div>
        <div class="detail-kv-label">Accepted Timestamp</div>
        <div class="detail-kv-value mono">${escapeHtml(formatDateTime(p.acceptanceTimestamp))}</div>
      </div>
      <div>
        <div class="detail-kv-label">Original Deadline</div>
        <div class="detail-kv-value mono">${escapeHtml(formatDateTime(p.originalDeadline))}</div>
      </div>
    </div>

    <div style="margin-bottom:16px;">
      <div class="detail-kv-label">Worker Explanation</div>
      <p style="margin-top:4px;font-size:0.88rem;">${p.reason ? escapeHtml(p.reason) : 'No worker explanation submitted yet.'}</p>
      ${renderPhotosGrid(p.supportingEvidence)}
    </div>

    <form id="admin-penalty-form">
      <div class="form-group">
        <label class="form-label" for="pen-decision-type">Administrator Decision</label>
        <select class="form-control" id="pen-decision-type" required>
          <option value="APPROVE_FINE">Approve Proposed Fine</option>
          <option value="REJECT_FINE">Reject Proposed Fine</option>
          <option value="REQUEST_EXPLANATION">Request Additional Explanation</option>
          <option value="GRANT_EXTENSION">Grant Justified Deadline Extension</option>
          <option value="CLOSE_NO_FINE">Close Accountability Case Without Fine</option>
        </select>
      </div>

      <div class="form-group" id="pen-amount-wrap">
        <label class="form-label" for="pen-amount">Approved Fine Amount (INR)</label>
        <input class="form-control mono" id="pen-amount" type="number" min="0" step="50" value="${escapeHtml(p.proposedFine || 500)}" />
      </div>

      <div class="form-group" id="pen-ext-wrap" style="display:none;">
        <label class="form-label" for="pen-new-deadline">Granted New Completion Deadline</label>
        <input class="form-control mono" id="pen-new-deadline" type="datetime-local" value="${escapeHtml(getDefaultFutureDatetimeLocal(24))}" />
      </div>

      <div class="form-group">
        <label class="form-label" for="pen-findings">Investigation Findings (Optional)</label>
        <textarea class="form-control" id="pen-findings" placeholder="Document verification of stores records, weather logs, or supervisor confirmation..."></textarea>
      </div>

      <div class="form-group">
        <label class="form-label" for="pen-reason">Decision Reason (Required · Recorded in Audit Log)</label>
        <textarea class="form-control" id="pen-reason" required minlength="5" placeholder="Provide clear reasoning for this administrative decision..."></textarea>
      </div>

      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-navy" id="pen-save-btn">Record Final Decision</button>
      </div>
    </form>
    `
  );

  const typeSelect = document.getElementById('pen-decision-type');
  const amtWrap = document.getElementById('pen-amount-wrap');
  const extWrap = document.getElementById('pen-ext-wrap');

  const syncFields = () => {
    const val = typeSelect.value;
    amtWrap.style.display = val === 'APPROVE_FINE' ? 'flex' : 'none';
    extWrap.style.display = val === 'GRANT_EXTENSION' ? 'flex' : 'none';
  };
  typeSelect.addEventListener('change', syncFields);
  syncFields();

  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('admin-penalty-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('pen-save-btn');
    btn.disabled = true;
    try {
      const decisionType = typeSelect.value;
      const body = {
        decisionType,
        adminDecision: document.getElementById('pen-reason').value.trim(),
        adminFindings: document.getElementById('pen-findings').value.trim(),
      };
      if (decisionType === 'APPROVE_FINE') {
        body.approvedFine = Number(document.getElementById('pen-amount').value);
      }
      if (decisionType === 'GRANT_EXTENSION') {
        body.newDeadline = new Date(document.getElementById('pen-new-deadline').value).toISOString();
      }
      const res = await apiRequest(`/penalties/${encodeURIComponent(penaltyId)}/review`, {
        method: 'PUT',
        body,
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function openPenaltyAuditModal(penaltyId) {
  const p = penaltiesList.find((x) => x._id === penaltyId);
  if (!p) return;
  openModal(
    `Audit History · ${p.complaintId?.complaintId || ''}`,
    `
    <div class="timeline">
      ${(p.auditTrail || [])
        .map(
          (entry) => `
        <div class="timeline-row">
          <div class="meta-inline">
            <strong class="mono">${escapeHtml(entry.action)}</strong>
            <span class="meta-sep">·</span>
            <span>${escapeHtml(entry.actorId?.name || entry.actorRole || 'system')}</span>
            <span class="meta-sep">·</span>
            <span class="mono">${escapeHtml(formatDateTime(entry.timestamp))}</span>
          </div>
          <p style="font-size:0.86rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(entry.notes)}</p>
        </div>`
        )
        .join('')}
    </div>
    `
  );
}

async function openComplaintDetailModal(id) {
  openModal('Complaint Record', '<p style="color:var(--ink-muted);">Loading complete complaint history...</p>');
  try {
    const data = await apiRequest(`/complaints/${encodeURIComponent(id)}`);
    const c = data.complaint;
    const history = data.history || [];
    const worker = c.acceptedBy || c.assignedWorker;
    document.getElementById('admin-modal-title').textContent = `${c.complaintId} · Complete Audit Record`;
    document.getElementById('admin-modal-body').innerHTML = `
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
        <div>
          <div class="meta-inline">
            <span class="mono" style="font-weight:700;">${escapeHtml(c.complaintId)}</span>
            <span class="meta-sep">·</span>
            <span>${escapeHtml(c.category)}</span>
            <span class="meta-sep">·</span>
            <span>Priority: ${escapeHtml(c.priority)}</span>
          </div>
          <h3 style="margin-top:6px;">${escapeHtml(c.title)}</h3>
        </div>
        <div>${renderStatusText(c.status)}</div>
      </div>

      ${renderProgressTracker(c.status, c.status === 'OVERDUE')}

      <div class="detail-kv-grid">
        <div>
          <div class="detail-kv-label">Citizen</div>
          <div class="detail-kv-value">${escapeHtml(c.citizenId?.name || 'Citizen')} (${escapeHtml(c.citizenId?.email || '')})</div>
        </div>
        <div>
          <div class="detail-kv-label">Location</div>
          <div class="detail-kv-value">${escapeHtml(c.location)}, ${escapeHtml(c.city)}, ${escapeHtml(c.district)}</div>
        </div>
        <div>
          <div class="detail-kv-label">Assigned Worker</div>
          <div class="detail-kv-value">${worker ? `${escapeHtml(worker.name)} (${escapeHtml(worker.department || '')})` : 'Unassigned'}</div>
        </div>
        <div>
          <div class="detail-kv-label">Expected Completion</div>
          <div class="detail-kv-value mono">${escapeHtml(formatDateTime(c.expectedCompletion))}</div>
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <div class="detail-kv-label">Description</div>
        <p style="margin-top:4px;font-size:0.9rem;">${escapeHtml(c.description)}</p>
        ${renderPhotosGrid(c.images)}
      </div>

      ${
        c.resolutionReport
          ? `<div class="alert alert-info"><strong>Resolution Report:</strong> ${escapeHtml(c.resolutionReport)}</div>${renderPhotosGrid(c.completionImages)}`
          : ''
      }

      <hr class="divider" />
      <h4 style="font-size:0.95rem;margin-bottom:8px;">Immutable Status History</h4>
      <div class="timeline">
        ${history
          .map(
            (h) => `
          <div class="timeline-row">
            <div class="meta-inline">
              ${renderStatusText(h.newStatus)}
              <span class="meta-sep">·</span>
              <span>${escapeHtml(h.updatedBy?.name || h.actorRole || 'System')}</span>
              <span class="meta-sep">·</span>
              <span class="mono">${escapeHtml(formatDateTime(h.timestamp))}</span>
            </div>
            ${h.remarks ? `<p style="font-size:0.85rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(h.remarks)}</p>` : ''}
          </div>`
          )
          .join('')}
      </div>
    `;
  } catch (err) {
    document.getElementById('admin-modal-body').innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function applyComplaintFilters() {
  const params = new URLSearchParams();
  const search = document.getElementById('f-search')?.value.trim();
  const category = document.getElementById('f-category')?.value;
  const status = document.getElementById('f-status')?.value;
  const location = document.getElementById('f-location')?.value.trim();
  const dateFrom = document.getElementById('f-date-from')?.value;
  const dateTo = document.getElementById('f-date-to')?.value;

  if (search) params.set('search', search);
  if (category && category !== 'ALL') params.set('category', category);
  if (status && status !== 'ALL') params.set('status', status);
  if (location) params.set('location', location);
  if (dateFrom) params.set('dateFrom', dateFrom);
  if (dateTo) params.set('dateTo', dateTo);

  try {
    const res = await apiRequest(`/admin/complaints?${params.toString()}`);
    renderAllComplaintsTable(res.complaints || []);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function runManualOverdueSweep() {
  try {
    const res = await apiRequest('/admin/overdue/check', { method: 'POST' });
    showToast(res.message, 'success');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function loadAllAdminData() {
  try {
    const [dashRes, compRes, workRes, overRes, penRes, anaRes] = await Promise.all([
      apiRequest('/admin/dashboard'),
      apiRequest('/admin/complaints'),
      apiRequest('/admin/workers'),
      apiRequest('/admin/overdue'),
      apiRequest('/penalties'),
      apiRequest('/admin/analytics'),
    ]);

    const k = dashRes.kpis || {};
    document.getElementById('adm-total').textContent = String(k.totalComplaints ?? 0);
    document.getElementById('adm-pending').textContent = String(k.pendingComplaints ?? 0);
    document.getElementById('adm-inprogress').textContent = String(k.inProgressComplaints ?? 0);
    document.getElementById('adm-resolved').textContent = String(k.resolvedComplaints ?? 0);
    document.getElementById('adm-overdue').textContent = String(k.overdueComplaints ?? 0);
    document.getElementById('adm-workers').textContent = String(k.totalWorkers ?? 0);
    document.getElementById('adm-verify-foot').textContent = `${k.awaitingVerification ?? 0} awaiting verification`;
    document.getElementById('adm-penalty-foot').textContent = `${k.pendingPenalties ?? 0} open fine reviews`;
    document.getElementById('nav-all-count').textContent = String(k.totalComplaints ?? 0);

    allComplaints = compRes.complaints || [];
    workersList = workRes.workers || [];
    overdueList = overRes.overdueComplaints || [];
    penaltiesList = penRes.penalties || [];

    renderCharts(anaRes.analytics || {});
    renderActivityFeed(dashRes.recentActivity || []);
    renderAllComplaintsTable(allComplaints);
    renderPendingApprovalTable();
    renderActiveAssignmentsTable();
    renderOverdueTable();
    renderPenaltiesSection();
    renderWorkersTables();
    notifController?.refreshNotifications();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function init() {
  const session = await requireRole('admin');
  if (!session) return;
  currentUser = session.user;

  document.getElementById('user-name').textContent = currentUser.name;
  document.getElementById('user-avatar').textContent = getInitials(currentUser.name);

  initSidebarAndDrawer();
  notifController = initNotificationDrawer();

  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
  });

  document.getElementById('logout-btn')?.addEventListener('click', logoutUser);
  document.getElementById('run-overdue-sweep-btn')?.addEventListener('click', runManualOverdueSweep);
  document.getElementById('overdue-check-inline-btn')?.addEventListener('click', runManualOverdueSweep);
  document.getElementById('fine-status-filter')?.addEventListener('change', renderPenaltiesSection);

  document.getElementById('admin-filter-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    applyComplaintFilters();
  });
  document.getElementById('f-reset-btn')?.addEventListener('click', () => {
    document.getElementById('admin-filter-form')?.reset();
    renderAllComplaintsTable(allComplaints);
  });

  const modalBackdrop = document.getElementById('admin-modal-backdrop');
  document.getElementById('admin-modal-close')?.addEventListener('click', closeModal);
  modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  // Create Worker Account form
  const workerForm = document.getElementById('create-worker-form');
  const workerAlert = document.getElementById('create-worker-alert');
  const workerBtn = document.getElementById('create-worker-btn');

  workerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    workerAlert.style.display = 'none';
    workerBtn.disabled = true;
    workerBtn.textContent = 'Creating...';

    const fd = new FormData(workerForm);
    try {
      const res = await apiRequest('/admin/workers', {
        method: 'POST',
        body: {
          name: fd.get('name'),
          email: fd.get('email'),
          phone: fd.get('phone'),
          department: fd.get('department'),
          password: fd.get('password'),
          role: fd.get('role'),
        },
      });
      workerAlert.className = 'alert alert-success';
      workerAlert.textContent = res.message;
      workerAlert.style.display = 'block';
      workerForm.reset();
      showToast(res.message, 'success');
      await loadAllAdminData();
    } catch (err) {
      workerAlert.className = 'alert alert-error';
      workerAlert.textContent = err.message;
      workerAlert.style.display = 'block';
    } finally {
      workerBtn.disabled = false;
      workerBtn.textContent = 'Create Authorized Account';
    }
  });

  await loadAllAdminData();
}

init();
