import {
  apiRequest,
  escapeHtml,
  formatDateTime,
  getDashboardPath,
  renderProgressTracker,
  renderStatusText,
} from './api.js';

// Mobile menu drawer toggle
const mobileBtn = document.getElementById('mobile-menu-btn');
const mobileDrawer = document.getElementById('mobile-nav-drawer');
if (mobileBtn && mobileDrawer) {
  mobileBtn.addEventListener('click', () => {
    const isOpen = mobileDrawer.classList.toggle('open');
    mobileBtn.setAttribute('aria-expanded', String(isOpen));
  });
  mobileDrawer.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      mobileDrawer.classList.remove('open');
      mobileBtn.setAttribute('aria-expanded', 'false');
    });
  });
}

// Check if already logged in to offer quick dashboard navigation
async function checkSession() {
  try {
    const res = await apiRequest('/auth/me');
    if (res.user) {
      const dashUrl = getDashboardPath(res.user.role);
      const actions = document.getElementById('header-auth-actions');
      if (actions) {
        actions.innerHTML = `<a href="${escapeHtml(dashUrl)}" class="btn btn-primary btn-sm">Open Dashboard</a>`;
      }
      const heroSubmit = document.getElementById('hero-submit-btn');
      if (heroSubmit && res.user.role === 'citizen') {
        heroSubmit.setAttribute('href', '/citizen-dashboard.html#submit');
      } else if (heroSubmit) {
        heroSubmit.setAttribute('href', dashUrl);
        heroSubmit.textContent = 'Go to My Dashboard';
      }
    }
  } catch {
    // Visitor is unauthenticated — keep default Login / Register actions
  }
}

// Load live platform statistics from MongoDB
async function loadPublicStats() {
  try {
    const res = await apiRequest('/public/stats');
    const s = res.stats || {};
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val ?? 0);
    };
    setVal('stat-total', s.totalComplaints ?? 0);
    setVal('stat-resolved', s.resolvedComplaints ?? 0);
    setVal('stat-workers', s.activeWorkers ?? 0);
    setVal('stat-inprogress', s.inProgressCount ?? 0);
  } catch {
    // Leave fallback dashes if unavailable
  }
}

// Public Complaint Tracker by ID
const trackForm = document.getElementById('public-track-form');
const trackInput = document.getElementById('public-track-input');
const trackError = document.getElementById('public-track-error');
const trackResult = document.getElementById('public-track-result');

if (trackForm && trackInput && trackResult) {
  trackForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = trackInput.value.trim().toUpperCase();
    if (!code) return;

    trackError.style.display = 'none';
    trackResult.style.display = 'none';

    try {
      const res = await apiRequest(`/public/track/${encodeURIComponent(code)}`);
      const c = res.complaint;
      const history = res.history || [];

      trackResult.innerHTML = `
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;align-items:flex-start;">
          <div>
            <div class="meta-inline">
              <span class="mono" style="font-weight:600;color:var(--navy);">${escapeHtml(c.complaintId)}</span>
              <span class="meta-sep">·</span>
              <span>${escapeHtml(c.category)}</span>
              <span class="meta-sep">·</span>
              <span>${escapeHtml(c.city)}, ${escapeHtml(c.district)}</span>
              <span class="meta-sep">·</span>
              <span>Priority: ${escapeHtml(c.priority)}</span>
            </div>
            <h3 style="margin-top:6px;font-size:1.15rem;color:var(--navy);">${escapeHtml(c.title)}</h3>
          </div>
          <div>${renderStatusText(c.status)}</div>
        </div>

        ${renderProgressTracker(c.status, Boolean(c.overdueAt && c.status === 'OVERDUE'))}

        <div class="detail-kv-grid" style="margin-bottom:14px;">
          <div>
            <div class="detail-kv-label">Submitted On</div>
            <div class="detail-kv-value mono">${escapeHtml(formatDateTime(c.createdAt))}</div>
          </div>
          <div>
            <div class="detail-kv-label">Expected Completion</div>
            <div class="detail-kv-value mono">${escapeHtml(formatDateTime(c.expectedCompletion))}</div>
          </div>
        </div>

        <hr class="divider" />
        <div style="font-size:0.85rem;font-weight:700;color:var(--navy);margin-bottom:8px;">Status Audit Trail</div>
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
                <span>Updated by ${escapeHtml(h.actorRole || 'system')}</span>
              </div>
              ${h.remarks ? `<p style="font-size:0.86rem;color:var(--ink-secondary);margin-top:4px;">${escapeHtml(h.remarks)}</p>` : ''}
            </div>`
            )
            .join('')}
        </div>
      `;
      trackResult.style.display = 'block';
    } catch (err) {
      trackError.textContent = err.message;
      trackError.style.display = 'block';
    }
  });
}

// Contact form submission
const contactForm = document.getElementById('contact-form');
const contactFeedback = document.getElementById('contact-feedback');
const contactSubmitBtn = document.getElementById('contact-submit-btn');

if (contactForm && contactFeedback) {
  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    contactFeedback.style.display = 'none';
    contactSubmitBtn.disabled = true;
    contactSubmitBtn.textContent = 'Sending...';

    const formData = new FormData(contactForm);
    try {
      const res = await apiRequest('/public/contact', {
        method: 'POST',
        body: {
          name: formData.get('name'),
          email: formData.get('email'),
          subject: formData.get('subject'),
          message: formData.get('message'),
        },
      });
      contactFeedback.className = 'alert alert-success';
      contactFeedback.textContent = res.message;
      contactFeedback.style.display = 'block';
      contactForm.reset();
    } catch (err) {
      contactFeedback.className = 'alert alert-error';
      contactFeedback.textContent = err.message;
      contactFeedback.style.display = 'block';
    } finally {
      contactSubmitBtn.disabled = false;
      contactSubmitBtn.textContent = 'Send Message';
    }
  });
}

checkSession();
loadPublicStats();
