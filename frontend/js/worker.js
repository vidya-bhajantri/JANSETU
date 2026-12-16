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
let assignments = [];
let penalties = [];
let notifController = null;

function switchView(viewName) {
  document.querySelectorAll('.view-panel').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.sidebar-link').forEach((b) => b.classList.remove('active'));
  document.getElementById(`view-${viewName}`)?.classList.add('active');
  document.querySelector(`.sidebar-link[data-view="${viewName}"]`)?.classList.add('active');

  const names = {
    assignments: 'Assigned Work',
    'active-work': 'Active & In Progress',
    accountability: 'Overdue & Accountability',
    completed: 'Completed & Verified',
  };
  const crumb = document.getElementById('topbar-section-name');
  if (crumb) crumb.textContent = names[viewName] || 'Field Worker';
  document.getElementById('dashboard-sidebar')?.classList.remove('mobile-open');
}

function openModal(title, html) {
  document.getElementById('worker-modal-title').textContent = title;
  document.getElementById('worker-modal-body').innerHTML = html;
  document.getElementById('worker-modal-backdrop').classList.add('open');
}

function closeModal() {
  document.getElementById('worker-modal-backdrop').classList.remove('open');
}

function renderAssignmentsTable() {
  const tbody = document.getElementById('worker-assignments-tbody');
  if (!tbody) return;
  const filter = document.getElementById('worker-status-filter')?.value || 'ALL';
  const rows = assignments.filter((a) => filter === 'ALL' || a.status === filter);

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><h3>No assignments in this category</h3><p>Assignments dispatched to you by Municipal Administration will appear here.</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((c) => {
      const timer = formatDeadlineCountdown(c.expectedCompletion, c.status);
      return `
        <tr>
          <td class="mono" style="font-weight:600;color:var(--navy);">${escapeHtml(c.complaintId)}</td>
          <td>
            <div style="font-weight:600;color:var(--navy);">${escapeHtml(c.title)}</div>
            <div class="meta-inline" style="margin-top:2px;">
              <span>${escapeHtml(c.location)}</span>
              <span class="meta-sep">·</span>
              <span>${escapeHtml(c.city)}</span>
            </div>
          </td>
          <td>
            <div>${escapeHtml(c.category)}</div>
            <div style="font-size:0.78rem;color:var(--ink-muted);">Priority: <strong>${escapeHtml(c.priority)}</strong></div>
          </td>
          <td class="mono">${escapeHtml(formatDateOnly(c.assignedAt || c.createdAt))}</td>
          <td>${renderStatusText(c.status)}</td>
          <td>
            ${
              c.expectedCompletion
                ? `<div class="mono" style="font-size:0.8125rem;">${escapeHtml(formatDateTime(c.expectedCompletion))}</div>
                   <div style="font-size:0.76rem;color:${timer.overdue ? 'var(--red)' : 'var(--teal)'};font-weight:600;">${escapeHtml(timer.label)}</div>`
                : '<span style="color:var(--ink-muted);">Set upon acceptance</span>'
            }
          </td>
          <td>
            <div class="action-row">
              ${c.status === 'ASSIGNED' ? `<button type="button" class="btn btn-primary btn-sm" data-accept-id="${escapeHtml(c._id)}">Accept</button>` : ''}
              ${c.status === 'ACCEPTED' ? `<button type="button" class="btn btn-teal btn-sm" data-start-id="${escapeHtml(c._id)}">Start Work</button>` : ''}
              ${['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(c.status) ? `<button type="button" class="btn btn-outline btn-sm" data-progress-id="${escapeHtml(c._id)}">Progress</button>` : ''}
              ${['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(c.status) ? `<button type="button" class="btn btn-navy btn-sm" data-complete-id="${escapeHtml(c._id)}">Complete</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-detail-id="${escapeHtml(c._id)}">Details</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  bindActionButtons(tbody);
}

function renderActiveWork() {
  const container = document.getElementById('worker-active-list');
  if (!container) return;
  const active = assignments.filter((c) => ['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(c.status));

  if (active.length === 0) {
    container.innerHTML = `<div class="empty-state"><h3>No active assignments</h3><p>Accept an assigned complaint to begin field execution.</p></div>`;
    return;
  }

  container.innerHTML = active
    .map((c) => {
      const timer = formatDeadlineCountdown(c.expectedCompletion, c.status);
      return `
        <div style="padding:18px 0;border-top:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;">
            <div>
              <div class="meta-inline">
                <span class="mono" style="font-weight:700;color:var(--navy);">${escapeHtml(c.complaintId)}</span>
                <span class="meta-sep">·</span>
                <span>${escapeHtml(c.category)}</span>
                <span class="meta-sep">·</span>
                <span>Priority: ${escapeHtml(c.priority)}</span>
                <span class="meta-sep">·</span>
                <span>${escapeHtml(c.location)}, ${escapeHtml(c.city)}</span>
              </div>
              <h3 style="font-size:1.05rem;margin-top:6px;">${escapeHtml(c.title)}</h3>
              <p style="font-size:0.88rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(c.description)}</p>
            </div>
            <div style="text-align:right;">
              <div>${renderStatusText(c.status)}</div>
              <div class="mono" style="font-size:0.8rem;margin-top:6px;">Deadline: ${escapeHtml(formatDateTime(c.expectedCompletion))}</div>
              <div style="font-size:0.8rem;font-weight:600;color:${timer.overdue ? 'var(--red)' : 'var(--teal)'};">${escapeHtml(timer.label)}</div>
            </div>
          </div>

          <div class="action-row" style="margin-top:14px;">
            ${c.status === 'ACCEPTED' ? `<button type="button" class="btn btn-teal btn-sm" data-start-id="${escapeHtml(c._id)}">Start Work Now</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-progress-id="${escapeHtml(c._id)}">Log Progress Update &amp; Photos</button>
            ${c.status !== 'OVERDUE' ? `<button type="button" class="btn btn-outline btn-sm" data-deadline-id="${escapeHtml(c._id)}">Revise Deadline</button>` : ''}
            <button type="button" class="btn btn-navy btn-sm" data-complete-id="${escapeHtml(c._id)}">Mark Completed &amp; Submit Report</button>
            <button type="button" class="btn btn-ghost btn-sm" data-detail-id="${escapeHtml(c._id)}">View Full History</button>
          </div>
        </div>
      `;
    })
    .join('');

  bindActionButtons(container);
}

function renderPenalties() {
  const container = document.getElementById('worker-penalties-list');
  if (!container) return;

  if (penalties.length === 0) {
    container.innerHTML = `<div class="empty-state"><h3>No overdue accountability cases</h3><p>All your accepted assignments are currently within their expected completion deadlines.</p></div>`;
    return;
  }

  container.innerHTML = penalties
    .map((p) => {
      const comp = p.complaintId || {};
      const canSubmitExplanation = ['PENDING_REVIEW', 'EXPLANATION_SUBMITTED', 'MORE_INFO_REQUESTED'].includes(p.status);
      return `
        <div style="padding:20px 0;border-top:1px solid var(--border);">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;">
            <div>
              <div class="meta-inline">
                <span class="mono" style="font-weight:700;color:var(--navy);">${escapeHtml(comp.complaintId || 'N/A')}</span>
                <span class="meta-sep">·</span>
                <span>Overdue Duration: <strong style="color:var(--red);">${escapeHtml(p.overdueDuration || 'Overdue')}</strong></span>
                <span class="meta-sep">·</span>
                <span class="mono">Proposed Fine: INR ${escapeHtml(p.proposedFine)}</span>
                ${p.status === 'FINE_APPROVED' ? `<span class="meta-sep">·</span><span class="mono" style="color:var(--red);font-weight:700;">Approved Fine: INR ${escapeHtml(p.approvedFine)}</span>` : ''}
              </div>
              <h3 style="font-size:1.05rem;margin-top:6px;">${escapeHtml(comp.title || 'Overdue Assignment')}</h3>
            </div>
            <div>${renderStatusText(p.status)}</div>
          </div>

          <div class="detail-kv-grid" style="margin-top:14px;margin-bottom:12px;">
            <div>
              <div class="detail-kv-label">Accepted On</div>
              <div class="detail-kv-value mono">${escapeHtml(formatDateTime(p.acceptanceTimestamp))}</div>
            </div>
            <div>
              <div class="detail-kv-label">Original Deadline</div>
              <div class="detail-kv-value mono">${escapeHtml(formatDateTime(p.originalDeadline))}</div>
            </div>
          </div>

          ${
            p.reason
              ? `<div style="margin-bottom:10px;">
                  <div class="detail-kv-label">Your Submitted Explanation</div>
                  <p style="font-size:0.88rem;margin-top:3px;">${escapeHtml(p.reason)}</p>
                  ${p.extensionRequested && p.requestedNewDeadline ? `<div class="meta-inline" style="margin-top:4px;"><span>Extension requested until <strong class="mono">${escapeHtml(formatDateTime(p.requestedNewDeadline))}</strong></span></div>` : ''}
                  ${renderPhotosGrid(p.supportingEvidence)}
                </div>`
              : `<div class="alert alert-warning">You have not yet submitted an explanation for this overdue case. Submit your explanation and supporting evidence below for administrator review.</div>`
          }

          ${
            p.adminDecision
              ? `<div class="alert ${p.status === 'FINE_APPROVED' ? 'alert-error' : 'alert-info'}" style="margin-top:10px;">
                  <strong>Administrator Decision (${escapeHtml(p.reviewedBy?.name || 'Admin')} · ${escapeHtml(formatDateTime(p.reviewedAt))}):</strong>
                  <p style="margin-top:4px;">${escapeHtml(p.adminDecision)}</p>
                  ${p.adminFindings ? `<p style="margin-top:4px;font-size:0.84rem;">Findings: ${escapeHtml(p.adminFindings)}</p>` : ''}
                </div>`
              : ''
          }

          <div class="action-row" style="margin-top:10px;">
            ${
              canSubmitExplanation
                ? `<button type="button" class="btn btn-primary btn-sm" data-explain-penalty="${escapeHtml(p._id)}" data-explain-complaint="${escapeHtml(comp._id || '')}">${p.reason ? 'Update Explanation / Upload Evidence' : 'Submit Explanation &amp; Request Extension'}</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-explain-penalty]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openExplanationModal(btn.getAttribute('data-explain-penalty'), btn.getAttribute('data-explain-complaint'));
    });
  });
}

function renderCompletedTable() {
  const tbody = document.getElementById('worker-completed-tbody');
  if (!tbody) return;
  const completed = assignments.filter((c) => ['COMPLETED', 'RESOLVED'].includes(c.status));
  if (completed.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><h3>No completed assignments yet</h3><p>Submit completion reports from your Active Work view once site work finishes.</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = completed
    .map(
      (c) => `
      <tr>
        <td class="mono" style="font-weight:600;color:var(--navy);">${escapeHtml(c.complaintId)}</td>
        <td>${escapeHtml(c.title)}</td>
        <td class="mono">${escapeHtml(formatDateTime(c.completedAt))}</td>
        <td>${renderStatusText(c.status)}</td>
        <td style="max-width:300px;font-size:0.84rem;color:var(--ink-secondary);">${escapeHtml((c.resolutionReport || '').slice(0, 110))}${c.resolutionReport && c.resolutionReport.length > 110 ? '...' : ''}</td>
        <td><button type="button" class="btn btn-outline btn-sm" data-detail-id="${escapeHtml(c._id)}">Details</button></td>
      </tr>
    `
    )
    .join('');

  bindActionButtons(tbody);
}

function bindActionButtons(root) {
  root.querySelectorAll('[data-accept-id]').forEach((btn) => {
    btn.addEventListener('click', () => openAcceptModal(btn.getAttribute('data-accept-id')));
  });
  root.querySelectorAll('[data-start-id]').forEach((btn) => {
    btn.addEventListener('click', () => startWorkImmediately(btn.getAttribute('data-start-id')));
  });
  root.querySelectorAll('[data-progress-id]').forEach((btn) => {
    btn.addEventListener('click', () => openProgressModal(btn.getAttribute('data-progress-id')));
  });
  root.querySelectorAll('[data-deadline-id]').forEach((btn) => {
    btn.addEventListener('click', () => openDeadlineModal(btn.getAttribute('data-deadline-id')));
  });
  root.querySelectorAll('[data-complete-id]').forEach((btn) => {
    btn.addEventListener('click', () => openCompleteModal(btn.getAttribute('data-complete-id')));
  });
  root.querySelectorAll('[data-detail-id]').forEach((btn) => {
    btn.addEventListener('click', () => openDetailModal(btn.getAttribute('data-detail-id')));
  });
}

function openAcceptModal(complaintMongoId) {
  const c = assignments.find((x) => x._id === complaintMongoId);
  if (!c) return;
  openModal(
    `Accept Assignment · ${c.complaintId}`,
    `
    <p style="font-size:0.9rem;color:var(--ink-secondary);margin-bottom:16px;">
      Accepting <strong>${escapeHtml(c.title)}</strong> atomically assigns responsibility to your Worker ID and starts UTC deadline monitoring.
    </p>
    <form id="accept-assignment-form">
      <div class="form-group">
        <label class="form-label" for="accept-deadline">Expected Completion Date &amp; Time</label>
        <input class="form-control mono" id="accept-deadline" type="datetime-local" required value="${escapeHtml(getDefaultFutureDatetimeLocal(24))}" />
        <div class="form-hint">Must be a valid future date and time. Stored in UTC on the server.</div>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary" id="accept-submit-btn">Confirm &amp; Accept Assignment</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('accept-assignment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawVal = document.getElementById('accept-deadline').value;
    const btn = document.getElementById('accept-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Accepting...';
    try {
      const iso = new Date(rawVal).toISOString();
      const res = await apiRequest(`/complaints/${encodeURIComponent(complaintMongoId)}/accept`, {
        method: 'PUT',
        body: { expectedCompletion: iso },
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllWorkerData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Confirm & Accept Assignment';
    }
  });
}

async function startWorkImmediately(complaintMongoId) {
  try {
    const res = await apiRequest(`/workers/assignments/${encodeURIComponent(complaintMongoId)}/progress`, {
      method: 'PUT',
      body: { action: 'START_WORK', description: 'Field team mobilized on site and began repair work.' },
    });
    showToast(res.message, 'success');
    await loadAllWorkerData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openProgressModal(complaintMongoId) {
  const c = assignments.find((x) => x._id === complaintMongoId);
  if (!c) return;
  openModal(
    `Update Field Progress · ${c.complaintId}`,
    `
    <form id="progress-update-form">
      <div class="form-group">
        <label class="form-label" for="prog-desc">Progress Description</label>
        <textarea class="form-control" id="prog-desc" name="description" required minlength="5" placeholder="Describe work completed so far, materials used, or field findings..."></textarea>
      </div>
      <div class="form-group">
        <label class="form-label" for="prog-imgs">Progress Photographs (Optional · up to 4 images)</label>
        <input class="form-control" id="prog-imgs" name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple />
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-teal" id="prog-submit-btn">Save Progress Update</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('progress-update-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const btn = document.getElementById('prog-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      const formData = new FormData(form);
      const res = await apiRequest(`/workers/assignments/${encodeURIComponent(complaintMongoId)}/progress`, {
        method: 'PUT',
        body: formData,
        isFormData: true,
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllWorkerData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Save Progress Update';
    }
  });
}

function openDeadlineModal(complaintMongoId) {
  const c = assignments.find((x) => x._id === complaintMongoId);
  if (!c) return;
  openModal(
    `Revise Expected Deadline · ${c.complaintId}`,
    `
    <p style="font-size:0.88rem;color:var(--ink-secondary);margin-bottom:14px;">
      Original deadline is permanently preserved in the audit log alongside any revision.
    </p>
    <form id="deadline-revise-form">
      <div class="form-group">
        <label class="form-label" for="rev-deadline">New Expected Completion Date &amp; Time</label>
        <input class="form-control mono" id="rev-deadline" type="datetime-local" required value="${escapeHtml(getDefaultFutureDatetimeLocal(36))}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="rev-reason">Reason for Revision</label>
        <textarea class="form-control" id="rev-reason" required minlength="5" placeholder="Explain why the deadline is being adjusted..."></textarea>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary" id="rev-submit-btn">Update Deadline</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('deadline-revise-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('rev-submit-btn');
    btn.disabled = true;
    try {
      const iso = new Date(document.getElementById('rev-deadline').value).toISOString();
      const reason = document.getElementById('rev-reason').value.trim();
      const res = await apiRequest(`/complaints/${encodeURIComponent(complaintMongoId)}/deadline`, {
        method: 'PUT',
        body: { expectedCompletion: iso, reason },
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllWorkerData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function openCompleteModal(complaintMongoId) {
  const c = assignments.find((x) => x._id === complaintMongoId);
  if (!c) return;
  openModal(
    `Submit Completion & Resolution Report · ${c.complaintId}`,
    `
    <div class="alert alert-info">Submitting completion notifies Municipal Administration for verification. The complaint becomes RESOLVED only after administrator sign-off.</div>
    <form id="complete-work-form">
      <div class="form-group">
        <label class="form-label" for="res-report">Detailed Resolution Report</label>
        <textarea class="form-control" id="res-report" name="resolutionReport" required minlength="10" placeholder="Summarize repairs completed, parts replaced, site testing results, and confirmation of normal operation..."></textarea>
      </div>
      <div class="form-group">
        <label class="form-label" for="res-imgs">Completion Photographs (JPEG/PNG/WebP · up to 4 images)</label>
        <input class="form-control" id="res-imgs" name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple />
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-navy" id="res-submit-btn">Mark Completed &amp; Submit for Verification</button>
      </div>
    </form>
    `
  );
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('complete-work-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('res-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Submitting...';
    try {
      const formData = new FormData(e.target);
      const res = await apiRequest(`/complaints/${encodeURIComponent(complaintMongoId)}/resolution`, {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllWorkerData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Mark Completed & Submit for Verification';
    }
  });
}

function openExplanationModal(penaltyId, complaintId) {
  const p = penalties.find((x) => x._id === penaltyId);
  openModal(
    'Submit Accountability Explanation & Evidence',
    `
    <form id="penalty-explanation-form">
      <input type="hidden" name="penaltyId" value="${escapeHtml(penaltyId)}" />
      <input type="hidden" name="complaintId" value="${escapeHtml(complaintId)}" />
      <div class="form-group">
        <label class="form-label" for="exp-reason">Explanation for Delay</label>
        <textarea class="form-control" id="exp-reason" name="reason" required minlength="10" placeholder="Explain circumstances such as parts stockout, weather emergency, site access delay, or incorrect assignment...">${escapeHtml(p?.reason || '')}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label" for="exp-evidence">Upload Supporting Evidence (Optional · up to 4 images)</label>
        <input class="form-control" id="exp-evidence" name="evidence" type="file" accept="image/jpeg,image/png,image/webp" multiple />
      </div>
      <div class="form-group">
        <label style="display:flex;align-items:center;gap:8px;font-size:0.875rem;font-weight:600;color:var(--navy);cursor:pointer;">
          <input type="checkbox" id="exp-ext-check" name="extensionRequested" value="true" ${p?.extensionRequested ? 'checked' : ''} />
          Request a justified deadline extension
        </label>
      </div>
      <div class="form-group" id="exp-ext-date-wrap" style="display:${p?.extensionRequested ? 'flex' : 'none'};">
        <label class="form-label" for="exp-ext-date">Requested New Completion Deadline</label>
        <input class="form-control mono" id="exp-ext-date" type="datetime-local" value="${escapeHtml(getDefaultFutureDatetimeLocal(24))}" />
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary" id="exp-submit-btn">Submit for Admin Review</button>
      </div>
    </form>
    `
  );

  const check = document.getElementById('exp-ext-check');
  const wrap = document.getElementById('exp-ext-date-wrap');
  check?.addEventListener('change', () => {
    wrap.style.display = check.checked ? 'flex' : 'none';
  });
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
  document.getElementById('penalty-explanation-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('exp-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Submitting...';
    try {
      const formData = new FormData(e.target);
      formData.set('extensionRequested', check.checked ? 'true' : 'false');
      if (check.checked) {
        const dtVal = document.getElementById('exp-ext-date').value;
        formData.set('requestedNewDeadline', new Date(dtVal).toISOString());
      }
      const res = await apiRequest('/penalties', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      showToast(res.message, 'success');
      closeModal();
      await loadAllWorkerData();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Submit for Admin Review';
    }
  });
}

async function openDetailModal(id) {
  openModal('Complaint Details', '<p style="color:var(--ink-muted);">Loading details...</p>');
  try {
    const data = await apiRequest(`/complaints/${encodeURIComponent(id)}`);
    const c = data.complaint;
    const history = data.history || [];
    document.getElementById('worker-modal-title').textContent = `${c.complaintId} · Field Assignment Record`;
    document.getElementById('worker-modal-body').innerHTML = `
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
          <div class="detail-kv-label">Location</div>
          <div class="detail-kv-value">${escapeHtml(c.location)}, ${escapeHtml(c.city)}, ${escapeHtml(c.district)}</div>
        </div>
        <div>
          <div class="detail-kv-label">Citizen Reporter</div>
          <div class="detail-kv-value">${escapeHtml(c.citizenId?.name || 'Citizen')} ${c.citizenId?.phone ? `(${escapeHtml(c.citizenId.phone)})` : ''}</div>
        </div>
        <div>
          <div class="detail-kv-label">Accepted At</div>
          <div class="detail-kv-value mono">${escapeHtml(formatDateTime(c.acceptedAt))}</div>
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

      ${c.resolutionReport ? `<div class="alert alert-info"><strong>Resolution Report:</strong> ${escapeHtml(c.resolutionReport)}</div>${renderPhotosGrid(c.completionImages)}` : ''}

      <hr class="divider" />
      <h4 style="font-size:0.95rem;margin-bottom:8px;">Status &amp; Audit History</h4>
      <div class="timeline">
        ${history
          .map(
            (h) => `
          <div class="timeline-row">
            <div class="meta-inline">
              ${renderStatusText(h.newStatus)}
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
    document.getElementById('worker-modal-body').innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function loadAllWorkerData() {
  try {
    const [dashRes, assignRes, penRes] = await Promise.all([
      apiRequest('/workers/dashboard'),
      apiRequest('/workers/assignments'),
      apiRequest('/penalties'),
    ]);

    const s = dashRes.stats || {};
    document.getElementById('wk-total').textContent = String(s.totalAssignments ?? 0);
    document.getElementById('wk-new').textContent = String(s.newAssignments ?? 0);
    document.getElementById('wk-accepted').textContent = String(s.accepted ?? 0);
    document.getElementById('wk-inprogress').textContent = String(s.inProgress ?? 0);
    document.getElementById('wk-completed').textContent = String(s.completed ?? 0);
    document.getElementById('wk-overdue').textContent = String(s.overdue ?? 0);
    document.getElementById('nav-overdue-count').textContent = String((penRes.penalties || []).length);

    assignments = assignRes.assignments || [];
    penalties = penRes.penalties || [];

    renderAssignmentsTable();
    renderActiveWork();
    renderPenalties();
    renderCompletedTable();
    notifController?.refreshNotifications();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function init() {
  const session = await requireRole('worker');
  if (!session) return;
  currentUser = session.user;

  document.getElementById('user-name').textContent = currentUser.name;
  document.getElementById('user-dept').textContent = currentUser.department || 'Field Worker';
  document.getElementById('user-avatar').textContent = getInitials(currentUser.name);

  initSidebarAndDrawer();
  notifController = initNotificationDrawer();

  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
  });
  document.getElementById('logout-btn')?.addEventListener('click', logoutUser);
  document.getElementById('refresh-worker-btn')?.addEventListener('click', loadAllWorkerData);
  document.getElementById('worker-status-filter')?.addEventListener('change', renderAssignmentsTable);

  const modalBackdrop = document.getElementById('worker-modal-backdrop');
  document.getElementById('worker-modal-close')?.addEventListener('click', closeModal);
  modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  await loadAllWorkerData();
}

init();
