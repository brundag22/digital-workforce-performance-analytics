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
  window._toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3200);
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

const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  kpis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
  submit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>',
  approvals: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  bell: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>'
};

async function switchDemoAccount(email) {
  try {
    const data = await API.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'Password@123' })
    });
    API.setSession(data.token, data.user);
    window.location.href = '/dashboard.html';
  } catch (err) {
    showToast(err.message, true);
  }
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
    { key: 'dashboard', label: 'Executive Dashboard', href: '/dashboard.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'kpis', label: 'KPI Registry', href: '/kpis.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'submit', label: 'Work Submission', href: '/submit.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'approvals', label: 'Supervisor Approvals', href: '/approvals.html', roles: ['Supervisor', 'Admin'] },
    { key: 'reports', label: 'Analytics & Scorecards', href: '/reports.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'profile', label: 'Profile & Attendance', href: '/profile.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'admin', label: 'Admin Governance', href: '/admin.html', roles: ['Admin'] }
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
      ${navItems.map(i => `<a class="nav-link ${i.key === pageKey ? 'active' : ''}" href="${i.href}">${ICONS[i.key]}<span>${i.label}</span></a>`).join('')}
      <div class="sidebar-footer">
        <div style="font-size:0.7rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.05em;">Quick Role Switch</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">
          <button class="btn btn-ghost btn-sm" style="padding:5px 4px;font-size:0.72rem;" onclick="switchDemoAccount('employee@gov.in')">Emp</button>
          <button class="btn btn-ghost btn-sm" style="padding:5px 4px;font-size:0.72rem;" onclick="switchDemoAccount('supervisor@gov.in')">Sup</button>
          <button class="btn btn-ghost btn-sm" style="padding:5px 4px;font-size:0.72rem;" onclick="switchDemoAccount('admin@gov.in')">Adm</button>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="openScorecardModal(${user.id})">My Appraisal Scorecard</button>
        <button class="btn btn-ghost btn-sm" onclick="toggleTheme()">Switch Theme</button>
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
      <div class="topbar-right">
        <button class="notif-btn" onclick="toggleNotifDrawer()" title="Notifications">
          ${ICONS.bell}
          <span class="notif-badge hidden" id="notifBadge">0</span>
        </button>
        <div class="user-chip">
          <span id="topbarUserName">${esc(user.name)}</span>
          <span class="role-pill" id="topbarUserRole">${esc(user.role)}</span>
        </div>
      </div>
    `;
  }

  // Sync live user identity from backend so cached name/role never goes stale
  API.request('/api/auth/me').then(fresh => {
    API.setSession(API.getToken(), { ...user, ...fresh });
    const nameEl = document.getElementById('topbarUserName');
    const roleEl = document.getElementById('topbarUserRole');
    if (nameEl) nameEl.textContent = fresh.name;
    if (roleEl) roleEl.textContent = fresh.role;
  }).catch(() => {});

  injectGlobalDrawers();
  loadNotifications();
  return user;
}

function injectGlobalDrawers() {
  if (document.getElementById('notifDrawer')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <aside class="drawer" id="notifDrawer">
      <div class="card-title">
        <span>Alerts & Activity</span>
        <div class="flex-row">
          <button class="btn btn-ghost btn-sm" onclick="markAllRead()">Mark Read</button>
          <button class="btn btn-ghost btn-sm" onclick="toggleNotifDrawer()">✕</button>
        </div>
      </div>
      <div id="notifList" style="overflow-y:auto;flex:1;"></div>
    </aside>

    <div class="modal-backdrop" id="globalModal" onclick="if(event.target===this) closeGlobalModal()">
      <div class="modal-card" id="globalModalBody"></div>
    </div>
  `;
  document.body.appendChild(wrap);
}

async function loadNotifications() {
  try {
    const data = await API.request('/api/notifications');
    const badge = document.getElementById('notifBadge');
    if (badge) {
      badge.textContent = data.unreadCount;
      badge.classList.toggle('hidden', data.unreadCount === 0);
    }
    const list = document.getElementById('notifList');
    if (list) {
      list.innerHTML = data.items.map(n => `
        <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="openNotif(${n.id}, '${esc(n.link)}')">
          <strong>${esc(n.title)}</strong>
          <div class="stat-sub">${esc(n.message)}</div>
          <div class="stat-sub" style="font-size:0.7rem;margin-top:4px;">${esc(n.created_at)}</div>
        </div>
      `).join('') || '<p class="stat-sub">No notifications yet.</p>';
    }
  } catch {}
}

async function openNotif(id, link) {
  await API.request(`/api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {});
  window.location.href = link || '/dashboard.html';
}

async function markAllRead() {
  await API.request('/api/notifications/read-all', { method: 'PATCH' });
  loadNotifications();
}

function toggleNotifDrawer() {
  document.getElementById('notifDrawer')?.classList.toggle('open');
}

function closeGlobalModal() {
  document.getElementById('globalModal')?.classList.remove('open');
}

function openEvidenceModal(url, title = 'Supporting Document') {
  const modal = document.getElementById('globalModal');
  const body = document.getElementById('globalModalBody');
  const isImg = /\.(png|jpg|jpeg|gif|webp)$/i.test(url);
  body.innerHTML = `
    <div class="card-title">
      <span>Evidence Preview — ${esc(title)}</span>
      <div class="flex-row">
        <a href="${esc(url)}" download class="btn btn-primary btn-sm">Download</a>
        <button class="btn btn-ghost btn-sm" onclick="closeGlobalModal()">Close</button>
      </div>
    </div>
    ${isImg
      ? `<img src="${esc(url)}" alt="Evidence" style="width:100%;max-height:68vh;object-fit:contain;border-radius:12px;" />`
      : `<iframe src="${esc(url)}" style="width:100%;height:65vh;border:1px solid var(--border);border-radius:12px;background:#fff;"></iframe>`
    }
  `;
  modal.classList.add('open');
}

async function openScorecardModal(userId) {
  try {
    const data = await API.request(`/api/analytics/scorecard/${userId}`);
    const modal = document.getElementById('globalModal');
    const body = document.getElementById('globalModalBody');
    body.innerHTML = `
      <div class="card-title no-print">
        <span>Official Appraisal Scorecard</span>
        <div class="flex-row">
          <button class="btn btn-primary btn-sm" onclick="window.print()">Print / Save PDF</button>
          <button class="btn btn-ghost btn-sm" onclick="closeGlobalModal()">Close</button>
        </div>
      </div>
      <div style="border:1px solid var(--border);border-radius:14px;padding:18px;">
        <div class="flex-row" style="justify-content:space-between;border-bottom:1px solid var(--border);padding-bottom:12px;margin-bottom:14px;">
          <div>
            <div class="stat-label">Government Workforce Appraisal Record</div>
            <h2 style="font-size:1.25rem;margin-top:2px;">${esc(data.employee.name)}</h2>
            <div class="stat-sub">${esc(data.employee.employee_code)} • ${esc(data.employee.designation)} • ${esc(data.employee.department_name || 'General')}</div>
          </div>
          <div style="text-align:right;">
            <div class="stat-label">Final Weighted Score</div>
            <div class="stat-value" style="font-size:1.6rem;">${esc(data.totalScore)} pts</div>
            <span class="badge badge-approved">Grade ${esc(data.appraisal.grade)} — ${esc(data.appraisal.label)}</span>
          </div>
        </div>
        <div class="stat-sub" style="margin-bottom:12px;">
          <strong>Cycle:</strong> ${esc(data.activeCycle?.name || 'Current Cycle')} &nbsp;|&nbsp;
          <strong>Supervisor:</strong> ${esc(data.employee.supervisor_name || 'Department Head')} &nbsp;|&nbsp;
          <strong>Verified Attendance:</strong> ${esc(data.attendanceDays)} day(s)
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>KPI</th><th>Achieved / Target</th><th>Weightage</th><th>Status</th><th>Score</th></tr></thead>
            <tbody>
              ${data.logs.map(l => `
                <tr>
                  <td><strong>${esc(l.kpi_code)}</strong>: ${esc(l.kpi_title)}</td>
                  <td>${esc(l.achieved_value)} / ${esc(l.target_value)}</td>
                  <td>${esc(l.weightage)}%</td>
                  <td><span class="badge ${badgeClass(l.status)}">${esc(l.status)}</span></td>
                  <td><strong>${esc(l.final_score)}</strong></td>
                </tr>
              `).join('') || '<tr><td colspan="5" class="stat-sub">No KPI submissions recorded in this cycle.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
    modal.classList.add('open');
  } catch (err) {
    showToast(err.message, true);
  }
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
