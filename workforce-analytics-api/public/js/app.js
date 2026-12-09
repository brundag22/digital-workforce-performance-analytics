const API = {
  getToken: () => localStorage.getItem('wf_token'),
  getUser: () => {
    try { return JSON.parse(localStorage.getItem('wf_user') || 'null'); }
    catch { return null; }
  },
  setSession: (token, user) => {
    localStorage.setItem('wf_token', token);
    localStorage.setItem('wf_user', JSON.stringify(user));
  },
  clearSession: () => {
    localStorage.removeItem('wf_token');
    localStorage.removeItem('wf_user');
  },
  async request(path, options = {}) {
    const token = API.getToken();
    const isForm = options.body instanceof FormData;
    const headers = { ...(options.headers || {}) };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (!isForm && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const res = await fetch(path, { ...options, headers });
    if (res.status === 401 && !path.includes('/auth/login')) {
      API.clearSession();
      window.location.href = '/';
      throw new Error('Session expired');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Request failed');
    return data;
  },
  async download(path, filename) {
    const token = API.getToken();
    const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error('Failed to export report');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
};

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, isError = false) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.borderColor = isError ? 'var(--danger)' : 'var(--accent)';
  el.style.display = 'block';
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

function applyTheme() {
  if (localStorage.getItem('wf_theme') === 'light') document.body.classList.add('light');
}

function toggleTheme() {
  document.body.classList.toggle('light');
  localStorage.setItem('wf_theme', document.body.classList.contains('light') ? 'light' : 'dark');
}

function badgeClass(status) {
  if (status === 'Approved') return 'badge-approved';
  if (status === 'Rejected') return 'badge-rejected';
  return 'badge-pending';
}

function initProtectedPage(pageKey, pageTitle, allowedRoles = ['Employee', 'Supervisor', 'Admin']) {
  applyTheme();
  const user = API.getUser();
  if (!API.getToken() || !user) {
    window.location.href = '/';
    return null;
  }
  if (!allowedRoles.includes(user.role)) {
    window.location.href = '/dashboard.html';
    return null;
  }

  const navItems = [
    { key: 'dashboard', label: 'Dashboard', href: '/dashboard.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'kpis', label: 'KPI Management', href: '/kpis.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'submit', label: 'Work Submission', href: '/submit.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'approvals', label: 'Supervisor Approvals', href: '/approvals.html', roles: ['Supervisor', 'Admin'] },
    { key: 'reports', label: 'Reports & Analytics', href: '/reports.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'profile', label: 'My Profile', href: '/profile.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'admin', label: 'Admin Panel', href: '/admin.html', roles: ['Admin'] }
  ].filter(i => i.roles.includes(user.role));

  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    sidebar.innerHTML = `
      <div class="brand">
        <div class="brand-mark">DW</div>
        <div>
          <h1>Workforce KPI</h1>
          <span>e-Governance Analytics</span>
        </div>
      </div>
      ${navItems.map(i => `<a class="nav-link ${i.key === pageKey ? 'active' : ''}" href="${i.href}">${i.label}</a>`).join('')}
      <div class="sidebar-footer">
        <button class="btn btn-ghost btn-sm" onclick="toggleTheme()">Toggle Theme</button>
        <button class="btn btn-danger btn-sm" onclick="logout()">Sign Out</button>
      </div>
    `;
  }

  const topbar = document.getElementById('topbar');
  if (topbar) {
    topbar.innerHTML = `
      <div class="topbar-left">
        <button class="menu-btn" onclick="toggleSidebar()">☰</button>
        <strong>${esc(pageTitle)}</strong>
      </div>
      <div class="user-chip">
        <span>${esc(user.name)}</span>
        <span class="role-pill">${esc(user.role)}</span>
      </div>
    `;
  }

  return user;
}

function toggleSidebar() {
  document.getElementById('sidebar')?.classList.toggle('open');
  document.getElementById('overlay')?.classList.toggle('open');
}

function logout() {
  API.clearSession();
  window.location.href = '/';
}

applyTheme();
