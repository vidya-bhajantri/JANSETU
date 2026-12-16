import {
  apiRequest,
  escapeHtml,
  formatDateOnly,
  formatDateTime,
  formatDeadlineCountdown,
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
let myComplaints = [];
let notifController = null;

function switchView(viewName) {
  document.querySelectorAll('.view-panel').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.sidebar-link').forEach((b) => b.classList.remove('active'));

  const targetPanel = document.getElementById(`view-${viewName}`);
  const targetBtn = document.querySelector(`.sidebar-link[data-view="${viewName}"]`);
  if (targetPanel) targetPanel.classList.add('active');
  if (targetBtn) targetBtn.classList.add('active');

  const titles = {
    'my-complaints': 'My Complaints',
    'submit-complaint': 'Submit Complaint',
    'track-complaint': 'Track Complaint',
  };
  const crumb = document.getElementById('topbar-section-name');
  if (crumb) crumb.textContent = titles[viewName] || 'Dashboard';

  const sidebar = document.getElementById('dashboard-sidebar');
  if (sidebar) sidebar.classList.remove('mobile-open');
}

function renderComplaintsTable() {
  const tbody = document.getElementById('citizen-complaints-tbody');
  if (!tbody) return;

  const search = (document.getElementById('citizen-search')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('citizen-status-filter')?.value || 'ALL';

  const filtered = myComplaints.filter((c) => {
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    if (search) {
      const hay = `${c.complaintId} ${c.title} ${c.category} ${c.location} ${c.city}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8">
          <div class="empty-state">
            <h3>No complaints found</h3>
            <p>${myComplaints.length === 0 ? 'Register your first civic complaint to start tracking resolution.' : 'Try adjusting your search or status filter.'}</p>
            ${myComplaints.length === 0 ? `<button type="button" class="btn btn-primary btn-sm" style="margin-top:12px;" id="empty-submit-btn">Submit First Complaint</button>` : ''}
          </div>
        </td>
      </tr>
    `;
    document.getElementById('empty-submit-btn')?.addEventListener('click', () => switchView('submit-complaint'));
    return;
  }

  tbody.innerHTML = filtered
    .map((c) => {
      const worker = c.acceptedBy || c.assignedWorker;
      const countdown = formatDeadlineCountdown(c.expectedCompletion, c.status);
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
          <td>${escapeHtml(c.category)}</td>
          <td class="mono">${escapeHtml(formatDateOnly(c.createdAt))}</td>
          <td>${renderStatusText(c.status)}</td>
          <td>${worker ? escapeHtml(worker.name) : '<span style="color:var(--ink-muted);">Pending assignment</span>'}</td>
          <td>
            ${
              c.expectedCompletion
                ? `<div class="mono" style="font-size:0.8125rem;">${escapeHtml(formatDateTime(c.expectedCompletion))}</div>
                   <div style="font-size:0.76rem;color:${countdown.overdue ? 'var(--red)' : 'var(--ink-muted)'};font-weight:${countdown.overdue ? '600' : '400'};">${escapeHtml(countdown.label)}</div>`
                : '<span style="color:var(--ink-muted);">Not set yet</span>'
            }
          </td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" data-open-detail="${escapeHtml(c._id)}">View Details</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-open-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openComplaintDetail(btn.getAttribute('data-open-detail')));
  });
}

async function loadMyComplaints() {
  try {
    const res = await apiRequest('/complaints');
    myComplaints = res.complaints || [];
    const s = res.stats || {};
    document.getElementById('kpi-total').textContent = String(s.total ?? 0);
    document.getElementById('kpi-pending').textContent = String(s.pending ?? 0);
    document.getElementById('kpi-inprogress').textContent = String(s.inProgress ?? 0);
    document.getElementById('kpi-resolved').textContent = String(s.resolved ?? 0);
    document.getElementById('kpi-overdue').textContent = String(s.overdue ?? 0);
    renderComplaintsTable();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function buildComplaintDetailHtml(data) {
  const c = data.complaint;
  const history = data.history || [];
  const worker = c.acceptedBy || c.assignedWorker;
  const countdown = formatDeadlineCountdown(c.expectedCompletion, c.status);

  return `
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:12px;">
      <div>
        <div class="meta-inline">
          <span class="mono" style="font-weight:700;color:var(--navy);">${escapeHtml(c.complaintId)}</span>
          <span class="meta-sep">·</span>
          <span>${escapeHtml(c.category)}</span>
          <span class="meta-sep">·</span>
          <span>Priority: ${escapeHtml(c.priority)}</span>
        </div>
        <h3 style="margin-top:6px;font-size:1.2rem;">${escapeHtml(c.title)}</h3>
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
        <div class="detail-kv-label">Submitted Date</div>
        <div class="detail-kv-value mono">${escapeHtml(formatDateTime(c.createdAt))}</div>
      </div>
      <div>
        <div class="detail-kv-label">Assigned Field Worker</div>
        <div class="detail-kv-value">${worker ? `${escapeHtml(worker.name)} (${escapeHtml(worker.department || 'Field Operations')})` : 'Not yet assigned'}</div>
      </div>
      <div>
        <div class="detail-kv-label">Expected Completion Deadline</div>
        <div class="detail-kv-value">
          ${c.expectedCompletion ? `<span class="mono">${escapeHtml(formatDateTime(c.expectedCompletion))}</span> · <span style="color:${countdown.overdue ? 'var(--red)' : 'var(--ink-secondary)'};font-weight:600;">${escapeHtml(countdown.label)}</span>` : 'Pending worker acceptance'}
        </div>
      </div>
    </div>

    <div style="margin-bottom:16px;">
      <div class="detail-kv-label">Complaint Description</div>
      <p style="margin-top:4px;font-size:0.92rem;color:var(--ink);">${escapeHtml(c.description)}</p>
      ${renderPhotosGrid(c.images)}
    </div>

    ${
      c.rejectionReason
        ? `<div class="alert alert-warning"><strong>Rejection Reason:</strong> ${escapeHtml(c.rejectionReason)}</div>`
        : ''
    }

    ${
      Array.isArray(c.progressUpdates) && c.progressUpdates.length > 0
        ? `
      <hr class="divider" />
      <h4 style="font-size:0.95rem;margin-bottom:10px;">Field Worker Progress Updates</h4>
      <div class="timeline">
        ${c.progressUpdates
          .map(
            (u) => `
          <div class="timeline-row">
            <div class="meta-inline">
              <strong>${escapeHtml(u.updatedBy?.name || 'Field Worker')}</strong>
              <span class="meta-sep">·</span>
              <span class="mono">${escapeHtml(formatDateTime(u.timestamp))}</span>
            </div>
            <p style="margin-top:4px;font-size:0.88rem;">${escapeHtml(u.description)}</p>
            ${renderPhotosGrid(u.images)}
          </div>`
          )
          .join('')}
      </div>
    `
        : ''
    }

    ${
      c.resolutionReport
        ? `
      <hr class="divider" />
      <div class="alert ${c.status === 'RESOLVED' ? 'alert-success' : 'alert-info'}" style="margin-bottom:10px;">
        <strong>${c.status === 'RESOLVED' ? 'Verified Final Resolution Report' : 'Submitted Resolution Report (Awaiting Admin Verification)'}</strong>
        <p style="margin-top:6px;">${escapeHtml(c.resolutionReport)}</p>
        ${c.verifiedAt ? `<div class="meta-inline" style="margin-top:8px;color:inherit;"><span>Verified by ${escapeHtml(c.verifiedBy?.name || 'Administrator')}</span><span class="meta-sep">·</span><span class="mono">${escapeHtml(formatDateTime(c.verifiedAt))}</span></div>` : ''}
        ${c.verificationRemarks ? `<div style="margin-top:4px;font-size:0.84rem;">Verification Remarks: ${escapeHtml(c.verificationRemarks)}</div>` : ''}
      </div>
      ${renderPhotosGrid(c.completionImages)}
    `
        : ''
    }

    <hr class="divider" />
    <h4 style="font-size:0.95rem;margin-bottom:10px;">Complete Status History</h4>
    <div class="timeline">
      ${history
        .map(
          (h) => `
        <div class="timeline-row">
          <div class="meta-inline">
            ${renderStatusText(h.newStatus)}
            <span class="meta-sep">·</span>
            <span class="mono">${escapeHtml(formatDateTime(h.timestamp))}</span>
            <span class="meta-sep">·</span>
            <span>${escapeHtml(h.updatedBy?.name || h.actorRole || 'System')}</span>
          </div>
          ${h.remarks ? `<p style="font-size:0.85rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(h.remarks)}</p>` : ''}
        </div>`
        )
        .join('')}
    </div>
  `;
}

async function openComplaintDetail(id) {
  const backdrop = document.getElementById('detail-modal-backdrop');
  const body = document.getElementById('detail-modal-body');
  const title = document.getElementById('detail-modal-title');
  if (!backdrop || !body) return;

  title.textContent = 'Complaint Details';
  body.innerHTML = '<p style="color:var(--ink-muted);">Loading complete complaint record...</p>';
  backdrop.classList.add('open');

  try {
    const data = await apiRequest(`/complaints/${encodeURIComponent(id)}`);
    title.textContent = `${data.complaint.complaintId} · Details & History`;
    body.innerHTML = buildComplaintDetailHtml(data);
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

async function init() {
  const session = await requireRole('citizen');
  if (!session) return;
  currentUser = session.user;

  document.getElementById('user-name').textContent = currentUser.name;
  document.getElementById('user-avatar').textContent = getInitials(currentUser.name);

  const dateInput = document.getElementById('c-date');
  if (dateInput) dateInput.value = formatDateOnly(new Date());

  initSidebarAndDrawer();
  notifController = initNotificationDrawer();

  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
  });

  document.getElementById('quick-new-complaint-btn')?.addEventListener('click', () => switchView('submit-complaint'));
  document.getElementById('logout-btn')?.addEventListener('click', logoutUser);
  document.getElementById('citizen-search')?.addEventListener('input', renderComplaintsTable);
  document.getElementById('citizen-status-filter')?.addEventListener('change', renderComplaintsTable);

  const modalBackdrop = document.getElementById('detail-modal-backdrop');
  document.getElementById('detail-modal-close')?.addEventListener('click', () => modalBackdrop.classList.remove('open'));
  modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) modalBackdrop.classList.remove('open');
  });

  // Submit Complaint form
  const submitForm = document.getElementById('submit-complaint-form');
  const submitAlert = document.getElementById('submit-complaint-alert');
  const submitBtn = document.getElementById('c-submit-btn');

  submitForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitAlert.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';

    try {
      const formData = new FormData(submitForm);
      const res = await apiRequest('/complaints', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      submitAlert.className = 'alert alert-success';
      submitAlert.textContent = `${res.message} Your Tracking ID is ${res.complaint.complaintId}.`;
      submitAlert.style.display = 'block';
      submitForm.reset();
      if (dateInput) dateInput.value = formatDateOnly(new Date());
      showToast(`Registered ${res.complaint.complaintId}`, 'success');

      await loadMyComplaints();
      notifController?.refreshNotifications();
    } catch (err) {
      submitAlert.className = 'alert alert-error';
      submitAlert.textContent = err.message;
      submitAlert.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Complaint';
    }
  });

  // Track Complaint by ID (citizen-scoped)
  const trackForm = document.getElementById('citizen-track-form');
  const trackError = document.getElementById('citizen-track-error');
  const trackResult = document.getElementById('citizen-track-result');

  trackForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('citizen-track-input').value.trim().toUpperCase();
    if (!code) return;
    trackError.style.display = 'none';
    trackResult.innerHTML = '<p style="color:var(--ink-muted);">Searching...</p>';

    try {
      const data = await apiRequest(`/complaints/${encodeURIComponent(code)}`);
      trackResult.innerHTML = `<hr class="divider" />${buildComplaintDetailHtml(data)}`;
    } catch (err) {
      trackResult.innerHTML = '';
      trackError.textContent = err.message;
      trackError.style.display = 'block';
    }
  });

  if (window.location.hash === '#submit') {
    switchView('submit-complaint');
  }

  await loadMyComplaints();
}

init();
