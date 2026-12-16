import { apiRequest, getDashboardPath } from './api.js';

// Password visibility toggles
document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetId = btn.getAttribute('data-toggle-password');
    const input = document.getElementById(targetId);
    if (!input) return;
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.textContent = showing ? 'Show' : 'Hide';
    btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });
});

function showFormAlert(el, message, type = 'error') {
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.style.display = 'block';
}

// Redirect immediately if user already has an active authenticated session
async function redirectIfAuthenticated() {
  try {
    const res = await apiRequest('/auth/me');
    if (res.user) {
      window.location.href = getDashboardPath(res.user.role);
    }
  } catch {
    // Not signed in
  }
}

// Login form handler
const loginForm = document.getElementById('login-form');
if (loginForm) {
  const alertEl = document.getElementById('login-alert');
  const submitBtn = document.getElementById('login-submit-btn');

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertEl.style.display = 'none';

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    if (!email || !password) {
      showFormAlert(alertEl, 'Please enter both your email address and password.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      showFormAlert(alertEl, 'Signed in successfully. Redirecting to dashboard...', 'success');
      window.location.href = getDashboardPath(res.user.role);
    } catch (err) {
      showFormAlert(alertEl, err.message, 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  });

  // Check if first-run Administrator bootstrap is needed
  const bootCard = document.getElementById('admin-bootstrap-card');
  const bootForm = document.getElementById('bootstrap-admin-form');
  const bootAlert = document.getElementById('bootstrap-alert');
  const bootSubmitBtn = document.getElementById('boot-submit-btn');

  apiRequest('/auth/bootstrap-status')
    .then((res) => {
      if (res.needsAdminSetup && bootCard) {
        bootCard.style.display = 'block';
      }
    })
    .catch(() => {});

  if (bootForm) {
    bootForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      bootAlert.style.display = 'none';

      const name = document.getElementById('boot-name').value.trim();
      const email = document.getElementById('boot-email').value.trim();
      const password = document.getElementById('boot-password').value;

      if (name.length < 2) {
        showFormAlert(bootAlert, 'Administrator name must be at least 2 characters.');
        return;
      }
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        showFormAlert(bootAlert, 'Please enter a valid administrator email.');
        return;
      }
      if (password.length < 8) {
        showFormAlert(bootAlert, 'Password must be at least 8 characters long.');
        return;
      }

      bootSubmitBtn.disabled = true;
      bootSubmitBtn.textContent = 'Creating Administrator...';

      try {
        const res = await apiRequest('/auth/bootstrap-admin', {
          method: 'POST',
          body: { name, email, password },
        });
        showFormAlert(bootAlert, 'Administrator initialized! Entering Admin Dashboard...', 'success');
        window.location.href = getDashboardPath(res.user.role);
      } catch (err) {
        showFormAlert(bootAlert, err.message, 'error');
        bootSubmitBtn.disabled = false;
        bootSubmitBtn.textContent = 'Create Administrator Account & Enter Dashboard';
      }
    });
  }
}

// Citizen Registration form handler
const registerForm = document.getElementById('register-form');
if (registerForm) {
  const alertEl = document.getElementById('register-alert');
  const submitBtn = document.getElementById('register-submit-btn');

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertEl.style.display = 'none';

    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const phone = document.getElementById('reg-phone').value.trim();
    const address = document.getElementById('reg-address').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirmPassword = document.getElementById('reg-confirm').value;

    if (name.length < 2) {
      showFormAlert(alertEl, 'Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      showFormAlert(alertEl, 'Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      showFormAlert(alertEl, 'Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      showFormAlert(alertEl, 'Password and confirmation do not match.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating Account...';

    try {
      const res = await apiRequest('/auth/register', {
        method: 'POST',
        body: { name, email, phone, address, password },
      });
      showFormAlert(alertEl, 'Registration successful! Redirecting to Citizen Dashboard...', 'success');
      window.location.href = getDashboardPath(res.user.role);
    } catch (err) {
      showFormAlert(alertEl, err.message, 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Register Citizen Account';
    }
  });
}

redirectIfAuthenticated();
