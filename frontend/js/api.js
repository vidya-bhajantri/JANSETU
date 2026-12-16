const API_BASE = '/api';

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeImageUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^\/(uploads|assets|src\/assets)\/[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body = null, isFormData = false } = options;
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
  };

  let requestBody = undefined;
  if (body !== null && body !== undefined) {
    if (isFormData) {
      requestBody = body;
    } else {
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: requestBody,
    credentials: 'include',
  });

  const data = await response.json().catch(() => ({
    success: false,
    message: 'Unexpected server response.',
  }));

  if (!response.ok) {
    const error = new Error(data.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export async function requireRole(expectedRole) {
  try {
    const res = await apiRequest('/auth/me');
    const user = res.user;
    if (!user) {
      window.location.href = '/login.html';
      return null;
    }
    if (expectedRole && user.role !== expectedRole) {
      window.location.href = getDashboardPath(user.role);
      return null;
    }
    return { user, unreadNotifications: res.unreadNotifications || 0 };
  } catch {
    window.location.href = '/login.html';
    return null;
  }
}

export function getDashboardPath(role) {
  if (role === 'admin') return '/admin-dashboard.html';
  if (role === 'worker') return '/worker-dashboard.html';
  return '/citizen-dashboard.html';
}

export async function logoutUser() {
  try {
    await apiRequest('/auth/logout', { method: 'POST' });
  } catch {
    // Ignore logout transport errors
  }
  window.location.href = '/login.html';
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatDeadlineCountdown(expectedCompletion, status) {
  if (!expectedCompletion) return { label: 'Not set', overdue: false };
  if (['COMPLETED', 'RESOLVED'].includes(status)) {
    return { label: `Target was ${formatDateTime(expectedCompletion)}`, overdue: false };
  }
  const diffMs = new Date(expectedCompletion).getTime() - Date.now();
  const absMins = Math.max(1, Math.floor(Math.abs(diffMs) / 60000));
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}m`);
  const span = parts.join(' ');

  if (diffMs < 0) {
    return { label: `Overdue by ${span}`, overdue: true };
  }
  return { label: `${span} remaining`, overdue: false };
}

export function formatStatusLabel(status) {
  const map = {
    SUBMITTED: 'Submitted',
    UNDER_REVIEW: 'Under Review',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
    ASSIGNED: 'Assigned',
    ACCEPTED: 'Accepted',
    IN_PROGRESS: 'In Progress',
    OVERDUE: 'Overdue',
    COMPLETED: 'Awaiting Verification',
    RESOLVED: 'Resolved',
    PENDING_REVIEW: 'Pending Review',
    EXPLANATION_SUBMITTED: 'Explanation Submitted',
    MORE_INFO_REQUESTED: 'More Info Requested',
    FINE_APPROVED: 'Fine Approved',
    FINE_REJECTED: 'Fine Rejected',
    EXTENSION_GRANTED: 'Extension Granted',
    CLOSED_NO_FINE: 'Closed (No Fine)',
  };
  return map[status] || status || 'Unknown';
}

export function renderStatusText(status) {
  const safeStatus = escapeHtml(status);
  const label = escapeHtml(formatStatusLabel(status));
  return `<span class="status-text status-${safeStatus}">${label}</span>`;
}

export function renderProgressTracker(status, isOverdue = false) {
  const steps = [
    { key: 'SUBMITTED', label: 'Submitted' },
    { key: 'UNDER_REVIEW', label: 'Under Review' },
    { key: 'APPROVED', label: 'Approved' },
    { key: 'ASSIGNED', label: 'Assigned' },
    { key: 'ACCEPTED', label: 'Accepted' },
    { key: 'IN_PROGRESS', label: 'In Progress' },
    { key: 'RESOLVED', label: 'Resolved' },
  ];

  const orderMap = {
    SUBMITTED: 0,
    UNDER_REVIEW: 1,
    APPROVED: 2,
    REJECTED: 1,
    ASSIGNED: 3,
    ACCEPTED: 4,
    IN_PROGRESS: 5,
    OVERDUE: 5,
    COMPLETED: 5,
    RESOLVED: 6,
  };

  const currentIndex = orderMap[status] ?? 0;

  let bannerHtml = '';
  if (status === 'OVERDUE' || isOverdue) {
    bannerHtml = `<div class="alert alert-error">This assignment has exceeded its expected completion deadline and is under automatic overdue accountability monitoring.</div>`;
  } else if (status === 'COMPLETED') {
    bannerHtml = `<div class="alert alert-info">Field work is completed and currently awaiting administrator verification before final Resolved confirmation.</div>`;
  } else if (status === 'REJECTED') {
    bannerHtml = `<div class="alert alert-warning">This complaint was rejected during administrative review.</div>`;
  }

  const stepsHtml = steps
    .map((step, idx) => {
      let cls = 'progress-step';
      if (status === 'RESOLVED' || idx < currentIndex) {
        cls += ' done';
      } else if (idx === currentIndex) {
        cls += status === 'OVERDUE' ? ' overdue' : ' current';
      }
      return `
        <div class="${cls}">
          <span class="progress-step-num">0${idx + 1}</span>
          <span>${escapeHtml(step.label)}</span>
        </div>
      `;
    })
    .join('');

  return `${bannerHtml}<div class="progress-tracker" role="list" aria-label="Complaint workflow progress">${stepsHtml}</div>`;
}

export function renderPhotosGrid(images) {
  if (!Array.isArray(images) || images.length === 0) return '';
  const valid = images.map(safeImageUrl).filter(Boolean);
  if (valid.length === 0) return '';
  return `
    <div class="photo-grid">
      ${valid
        .map(
          (src) => `
        <a href="${escapeHtml(src)}" target="_blank" rel="noopener noreferrer" class="photo-thumb">
          <img src="${escapeHtml(src)}" alt="Supporting civic documentation" loading="lazy" />
        </a>`
        )
        .join('')}
    </div>
  `;
}

export function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast-error' : type === 'success' ? 'toast-success' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4200);
}

export function initSidebarAndDrawer() {
  const sidebar = document.getElementById('dashboard-sidebar');
  const collapseBtn = document.getElementById('sidebar-collapse-btn');
  const mobileBtn = document.getElementById('mobile-sidebar-btn');

  if (collapseBtn && sidebar) {
    collapseBtn.addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
    });
  }

  if (mobileBtn && sidebar) {
    mobileBtn.addEventListener('click', () => {
      sidebar.classList.toggle('mobile-open');
    });
  }

  document.addEventListener('click', (e) => {
    if (
      sidebar &&
      sidebar.classList.contains('mobile-open') &&
      !sidebar.contains(e.target) &&
      mobileBtn &&
      !mobileBtn.contains(e.target)
    ) {
      sidebar.classList.remove('mobile-open');
    }
  });
}

export function initNotificationDrawer() {
  const trigger = document.getElementById('notif-trigger-btn');
  const backdrop = document.getElementById('notif-drawer-backdrop');
  const closeBtn = document.getElementById('notif-close-btn');
  const markAllBtn = document.getElementById('notif-mark-all-btn');
  const listEl = document.getElementById('notif-list');
  const countEl = document.getElementById('notif-unread-count');

  async function refreshNotifications() {
    try {
      const data = await apiRequest('/notifications');
      const unread = data.unreadCount || 0;
      if (countEl) {
        countEl.textContent = unread > 0 ? String(unread) : '0';
      }
      if (!listEl) return;
      if (!data.notifications || data.notifications.length === 0) {
        listEl.innerHTML = `<div class="empty-state"><h3>No notifications yet</h3><p>Updates about complaints, assignments, and deadlines will appear here.</p></div>`;
        return;
      }
      listEl.innerHTML = data.notifications
        .map(
          (n) => `
        <div class="notif-item ${n.isRead ? '' : 'unread'}">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
            <div class="notif-title">${escapeHtml(n.title)}</div>
            ${
              !n.isRead
                ? `<button type="button" class="btn btn-ghost btn-sm" data-mark-read="${escapeHtml(n._id)}">Mark read</button>`
                : ''
            }
          </div>
          <div class="notif-msg">${escapeHtml(n.message)}</div>
          <div class="meta-inline" style="margin-top:6px;">
            <span class="mono">${escapeHtml(formatDateTime(n.createdAt))}</span>
            ${n.complaintCode ? `<span class="meta-sep">·</span><span class="mono">${escapeHtml(n.complaintCode)}</span>` : ''}
          </div>
        </div>`
        )
        .join('');

      listEl.querySelectorAll('[data-mark-read]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiRequest(`/notifications/${btn.getAttribute('data-mark-read')}/read`, { method: 'PUT' });
            refreshNotifications();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch {
      // Ignore background refresh error
    }
  }

  if (trigger && backdrop) {
    trigger.addEventListener('click', () => {
      backdrop.classList.add('open');
      refreshNotifications();
    });
  }
  if (closeBtn && backdrop) {
    closeBtn.addEventListener('click', () => backdrop.classList.remove('open'));
  }
  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.remove('open');
    });
  }
  if (markAllBtn) {
    markAllBtn.addEventListener('click', async () => {
      try {
        await apiRequest('/notifications/read-all', { method: 'PUT' });
        refreshNotifications();
        showToast('All notifications marked as read.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  refreshNotifications();
  return { refreshNotifications };
}

export function getInitials(name) {
  if (!name) return 'JS';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function getDefaultFutureDatetimeLocal(hoursAhead = 24) {
  const dt = new Date(Date.now() + hoursAhead * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}
