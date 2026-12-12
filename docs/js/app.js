// Self-Contained Static Storage Engine for GitHub Pages Deployment
const GH_DB_KEY = 'wf_gh_pages_db_v2';

const DEFAULT_DEPARTMENTS = [
  { id: 1, name: 'Revenue & Citizen Services', code: 'REV', head_name: 'Department Head' },
  { id: 2, name: 'Public Works & Infrastructure', code: 'PWD', head_name: 'Department Head' },
  { id: 3, name: 'Digital Governance & IT', code: 'DIT', head_name: 'Department Head' }
];

const DEFAULT_CYCLES = [
  { id: 1, name: 'Q4 2026 Performance Cycle', cycle_type: 'Quarterly', start_date: '2026-10-01', end_date: '2026-12-31', is_active: 1 }
];

const DEFAULT_KPIS = [
  { id: 1, kpi_code: 'KPI-001', category: 'Service Delivery', title: 'Timely Certificate Processing', description: 'Process citizen income and caste applications within 48-hour SLA', department_id: 1, target_value: 50, weightage: 40, evaluation_cycle: 'Quarterly' },
  { id: 2, kpi_code: 'KPI-002', category: 'Citizen Satisfaction', title: 'Grievance Resolution Rate', description: 'Resolve public portal complaints with verified closure', department_id: 1, target_value: 30, weightage: 35, evaluation_cycle: 'Quarterly' },
  { id: 3, kpi_code: 'KPI-003', category: 'Compliance', title: 'Field Inspection Audits', description: 'Complete ward infrastructure verification reports accurately', department_id: 2, target_value: 20, weightage: 50, evaluation_cycle: 'Monthly' },
  { id: 4, kpi_code: 'KPI-004', category: 'Digital Operations', title: 'Portal Uptime & Ticket SLA', description: 'Resolve district portal support tickets under 4 hours', department_id: 3, target_value: 40, weightage: 50, evaluation_cycle: 'Quarterly' }
];

function nextId(list) {
  if (!Array.isArray(list) || list.length === 0) return 1;
  return Math.max(0, ...list.map(item => Number(item.id) || 0)) + 1;
}

function getStore() {
  let parsed = null;
  try {
    const raw = localStorage.getItem(GH_DB_KEY);
    if (raw) parsed = JSON.parse(raw);
  } catch {}

  const db = (parsed && typeof parsed === 'object') ? parsed : {};
  if (!Array.isArray(db.departments) || db.departments.length === 0) db.departments = [...DEFAULT_DEPARTMENTS];
  if (!Array.isArray(db.cycles) || db.cycles.length === 0) db.cycles = [...DEFAULT_CYCLES];
  if (!Array.isArray(db.kpis)) db.kpis = [...DEFAULT_KPIS];
  if (!Array.isArray(db.users)) db.users = [];
  if (!Array.isArray(db.work_logs)) db.work_logs = [];
  if (!Array.isArray(db.attendance)) db.attendance = [];
  if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
  if (!Array.isArray(db.notifications)) db.notifications = [];

  localStorage.setItem(GH_DB_KEY, JSON.stringify(db));
  return db;
}

function saveStore(db) {
  localStorage.setItem(GH_DB_KEY, JSON.stringify(db));
}

function calcGrade(score) {
  const s = Number(score) || 0;
  if (s >= 90) return { grade: 'A+', label: 'Outstanding' };
  if (s >= 80) return { grade: 'A', label: 'Exceeds Expectations' };
  if (s >= 70) return { grade: 'B', label: 'Meets Expectations' };
  if (s >= 60) return { grade: 'C', label: 'Needs Improvement' };
  return { grade: 'D', label: 'Developing / Action Needed' };
}

function pushAudit(db, user, action, details) {
  if (!Array.isArray(db.audit_logs)) db.audit_logs = [];
  db.audit_logs.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    user_id: user?.id || null,
    user_name: user?.name || 'System',
    role: user?.role || 'System',
    action,
    details,
    created_at: new Date().toISOString().replace('T', ' ').slice(0, 19)
  });
}

function pushNotif(db, userId, title, message, link = 'dashboard.html') {
  if (!userId) return;
  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    user_id: userId,
    title,
    message,
    link,
    is_read: 0,
    created_at: new Date().toISOString().replace('T', ' ').slice(0, 19)
  });
}

function readFilePreview(file) {
  return new Promise((resolve) => {
    if (!file || !file.size) return resolve(null);
    if (file.size > 900 * 1024) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="320"><rect width="100%" height="100%" fill="#0f172a"/><text x="50%" y="46%" fill="#38bdf8" font-family="sans-serif" font-size="20" text-anchor="middle">Verified Document Attached</text><text x="50%" y="58%" fill="#94a3b8" font-family="sans-serif" font-size="14" text-anchor="middle">${file.name} (${Math.round(file.size / 1024)} KB)</text></svg>`;
      return resolve('data:image/svg+xml;utf8,' + encodeURIComponent(svg));
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

const API = {
  getToken: () => localStorage.getItem('wf_gh_token'),
  getUser: () => {
    try { return JSON.parse(localStorage.getItem('wf_gh_user') || 'null'); }
    catch { return null; }
  },
  setSession: (token, user) => {
    localStorage.setItem('wf_gh_token', token);
    localStorage.setItem('wf_gh_user', JSON.stringify(user));
  },
  clearSession: () => {
    localStorage.removeItem('wf_gh_token');
    localStorage.removeItem('wf_gh_user');
  },
  async request(rawPath, options = {}) {
    const [pathname, queryStr] = rawPath.split('?');
    const query = new URLSearchParams(queryStr || '');
    const method = (options.method || 'GET').toUpperCase();
    const db = getStore();
    const sessionUser = API.getUser();
    const me = sessionUser ? db.users.find(u => u.id === sessionUser.id) : null;

    let body = {};
    if (options.body instanceof FormData) {
      for (const [k, v] of options.body.entries()) body[k] = v;
    } else if (typeof options.body === 'string') {
      try { body = JSON.parse(options.body); } catch {}
    }

    // AUTH ROUTES
    if (pathname === '/api/auth/setup-status') {
      return { needsSetup: db.users.length === 0, userCount: db.users.length, departments: db.departments };
    }
    if (pathname === '/api/auth/departments') {
      return db.departments;
    }
    if (pathname === '/api/auth/register' && method === 'POST') {
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const role = ['Employee', 'Supervisor', 'Admin'].includes(body.role) ? body.role : 'Employee';
      const department_id = Number(body.department_id) || 1;
      const designation = String(body.designation || 'Officer').trim() || 'Officer';

      if (!name || !email || password.length < 6) throw new Error('Valid name, email, and 6+ character password required');
      if (db.users.some(u => u.email === email)) throw new Error('An account with this email already exists');

      const dept = db.departments.find(d => d.id === department_id);
      const empCode = `GOV-${role.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const newUser = {
        id: nextId(db.users),
        employee_code: empCode,
        name,
        email,
        password,
        role,
        department_id,
        department_name: dept?.name || 'General',
        designation,
        contact_details: '',
        employment_status: 'Active',
        supervisor_id: null,
        created_at: new Date().toISOString()
      };
      db.users.push(newUser);
      pushAudit(db, newUser, 'USER_REGISTER', `Registered ${email} (${empCode}) as ${role}`);
      pushNotif(db, newUser.id, 'Workspace Initialized', `Welcome ${name}. Your ${role} workspace (${empCode}) is ready.`, 'dashboard.html');
      saveStore(db);
      const { password: _, ...safeUser } = newUser;
      return { token: `gh-jwt-${newUser.id}`, user: safeUser };
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const user = db.users.find(u => u.email === email && u.password === password);
      if (!user) throw new Error('Invalid email or password');
      const dept = db.departments.find(d => d.id === user.department_id);
      const mgr = db.users.find(s => s.id === user.supervisor_id);
      const { password: _, ...safeUser } = user;
      safeUser.department_name = dept?.name || 'General';
      safeUser.manager_name = mgr?.name || null;
      pushAudit(db, safeUser, 'USER_LOGIN', 'Signed into portal');
      saveStore(db);
      return { token: `gh-jwt-${user.id}`, user: safeUser };
    }
    if (pathname === '/api/auth/me' && method === 'GET') {
      if (!me) { API.clearSession(); window.location.href = 'index.html'; throw new Error('Session expired'); }
      const dept = db.departments.find(d => d.id === me.department_id);
      const mgr = db.users.find(s => s.id === me.supervisor_id);
      const { password: _, ...safeUser } = me;
      return { ...safeUser, department_name: dept?.name || 'General', manager_name: mgr?.name || null };
    }
    if (pathname === '/api/auth/me' && method === 'PATCH') {
      if (!me) throw new Error('Not authorized');
      if (body.name) me.name = body.name;
      if (body.designation) me.designation = body.designation;
      if (body.contact_details !== undefined) me.contact_details = body.contact_details;
      pushAudit(db, me, 'PROFILE_UPDATE', 'Updated personal profile details');
      saveStore(db);
      return { message: 'Profile updated successfully' };
    }

    // KPI ROUTES
    if (pathname === '/api/kpis' && method === 'GET') {
      const deptId = Number(query.get('department_id')) || null;
      return db.kpis
        .filter(k => !deptId || k.department_id === deptId)
        .map(k => ({ ...k, department_name: db.departments.find(d => d.id === k.department_id)?.name || 'All' }));
    }
    if (pathname === '/api/kpis' && method === 'POST') {
      const kpiCode = `KPI-${Math.floor(100 + Math.random() * 900)}`;
      const kpi = {
        id: nextId(db.kpis),
        kpi_code: kpiCode,
        category: body.category || 'General',
        title: body.title,
        description: body.description || '',
        department_id: Number(body.department_id) || 1,
        target_value: Number(body.target_value),
        weightage: Number(body.weightage),
        evaluation_cycle: body.evaluation_cycle || 'Quarterly'
      };
      db.kpis.unshift(kpi);
      pushAudit(db, me, 'KPI_CREATED', `Created ${kpiCode}: ${kpi.title} (${kpi.weightage}% weightage)`);
      db.users.filter(u => u.role === 'Employee').forEach(emp => pushNotif(db, emp.id, 'New KPI Assigned', `${kpiCode}: ${kpi.title} is now active.`, 'kpis.html'));
      saveStore(db);
      return kpi;
    }
    if (pathname.startsWith('/api/kpis/') && method === 'DELETE') {
      const id = Number(pathname.split('/').pop());
      db.kpis = db.kpis.filter(k => k.id !== id);
      db.work_logs = db.work_logs.filter(w => w.kpi_id !== id);
      pushAudit(db, me, 'KPI_DELETED', `Deleted KPI #${id}`);
      saveStore(db);
      return { message: 'KPI deleted' };
    }

    // WORKLOG ROUTES
    if (pathname === '/api/worklogs' && method === 'POST') {
      const kpiId = Number(body.kpi_id);
      const kpi = db.kpis.find(k => k.id === kpiId);
      if (!kpi) throw new Error('KPI not found');
      const activeCycle = db.cycles.find(c => c.is_active) || db.cycles[0];
      const evidenceUrl = body.evidence instanceof File ? await readFilePreview(body.evidence) : null;
      const log = {
        id: nextId(db.work_logs),
        employee_id: me.id,
        kpi_id: kpiId,
        cycle_id: activeCycle?.id || 1,
        task_description: body.task_description,
        achieved_value: Number(body.achieved_value),
        evidence_url: evidenceUrl,
        status: 'Pending Approval',
        supervisor_remarks: '',
        approved_score: 0,
        final_score: 0,
        created_at: new Date().toISOString().replace('T', ' ').slice(0, 19)
      };
      db.work_logs.unshift(log);
      pushAudit(db, me, 'WORKLOG_SUBMITTED', `Submitted log #${log.id} for ${kpi.kpi_code}`);
      db.users.filter(u => ['Supervisor', 'Admin'].includes(u.role)).forEach(sup =>
        pushNotif(db, sup.id, 'New Work Log Submitted', `${me.name} submitted evidence for ${kpi.kpi_code}.`, 'approvals.html')
      );
      saveStore(db);
      return log;
    }
    if (pathname === '/api/worklogs/my' && method === 'GET') {
      return db.work_logs.filter(w => w.employee_id === me?.id).map(w => {
        const k = db.kpis.find(x => x.id === w.kpi_id) || {};
        return { ...w, kpi_code: k.kpi_code, kpi_title: k.title, target_value: k.target_value, weightage: k.weightage };
      });
    }
    if (pathname === '/api/worklogs' && method === 'GET') {
      const status = query.get('status');
      const scope = query.get('scope');
      return db.work_logs.filter(w => {
        if (status && w.status !== status) return false;
        const emp = db.users.find(u => u.id === w.employee_id);
        if (scope === 'team' && emp?.supervisor_id !== me?.id) return false;
        return true;
      }).map(w => {
        const emp = db.users.find(u => u.id === w.employee_id) || {};
        const dept = db.departments.find(d => d.id === emp.department_id);
        const k = db.kpis.find(x => x.id === w.kpi_id) || {};
        return {
          ...w,
          employee_name: emp.name,
          employee_code: emp.employee_code,
          department_name: dept?.name || '',
          kpi_code: k.kpi_code,
          kpi_title: k.title,
          target_value: k.target_value,
          weightage: k.weightage
        };
      });
    }
    if (pathname.endsWith('/review') && method === 'PATCH') {
      const id = Number(pathname.split('/')[3]);
      const log = db.work_logs.find(w => w.id === id);
      if (!log) throw new Error('Work log not found');
      const k = db.kpis.find(x => x.id === log.kpi_id) || { target_value: 1, weightage: 0, kpi_code: 'KPI', title: '' };
      const pct = k.target_value > 0 ? Number(Math.min((log.achieved_value / k.target_value) * 100, 100).toFixed(1)) : 0;
      log.status = body.status;
      log.supervisor_remarks = body.supervisor_remarks || '';
      log.approved_score = body.status === 'Approved' ? pct : 0;
      log.final_score = body.status === 'Approved' ? Number(((pct / 100) * k.weightage).toFixed(2)) : 0;
      pushAudit(db, me, `WORKLOG_${body.status.toUpperCase()}`, `${body.status} log #${id} (Score: ${log.final_score})`);
      pushNotif(db, log.employee_id, `Work Log ${body.status}`, `${k.kpi_code} was ${body.status.toLowerCase()} by ${me.name}. Score: ${log.final_score} pts.`, 'submit.html');
      saveStore(db);
      return log;
    }

    // ADMIN ROUTES
    if (pathname === '/api/admin/departments' && method === 'GET') return db.departments;
    if (pathname === '/api/admin/departments' && method === 'POST') {
      const dept = { id: nextId(db.departments), name: body.name, code: String(body.code).toUpperCase(), head_name: body.head_name || 'Unassigned' };
      db.departments.push(dept);
      pushAudit(db, me, 'DEPT_CREATED', `Created department ${dept.name}`);
      saveStore(db);
      return dept;
    }
    if (pathname === '/api/admin/users' && method === 'GET') {
      return db.users.map(({ password: _, ...u }) => ({
        ...u,
        department_name: db.departments.find(d => d.id === u.department_id)?.name || '-',
        manager_name: db.users.find(s => s.id === u.supervisor_id)?.name || null
      }));
    }
    if (pathname === '/api/admin/users' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      if (db.users.some(u => u.email === email)) throw new Error('Email already registered');
      const role = body.role || 'Employee';
      const empCode = `GOV-${role.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const newUser = {
        id: nextId(db.users),
        employee_code: empCode,
        name: body.name,
        email,
        password: body.password,
        role,
        department_id: Number(body.department_id) || 1,
        supervisor_id: body.supervisor_id ? Number(body.supervisor_id) : null,
        designation: body.designation || 'Officer',
        contact_details: body.contact_details || '',
        employment_status: 'Active'
      };
      db.users.push(newUser);
      pushAudit(db, me, 'STAFF_ONBOARDED', `Onboarded ${newUser.name} (${empCode}) as ${role}`);
      saveStore(db);
      return newUser;
    }
    if (pathname.startsWith('/api/admin/users/') && method === 'PATCH') {
      const id = Number(pathname.split('/').pop());
      const target = db.users.find(u => u.id === id);
      if (target) {
        if (body.role) target.role = body.role;
        if (body.employment_status) target.employment_status = body.employment_status;
        if (body.supervisor_id !== undefined) target.supervisor_id = body.supervisor_id ? Number(body.supervisor_id) : null;
        pushAudit(db, me, 'USER_GOVERNANCE_UPDATE', `Updated ${target.name} (${target.role})`);
        saveStore(db);
      }
      return { message: 'User updated' };
    }
    if (pathname === '/api/admin/cycles' && method === 'GET') return [...db.cycles].reverse();
    if (pathname === '/api/admin/cycles' && method === 'POST') {
      db.cycles.forEach(c => { c.is_active = 0; });
      const cycle = { id: nextId(db.cycles), name: body.name, cycle_type: body.cycle_type || 'Quarterly', start_date: body.start_date, end_date: body.end_date, is_active: 1 };
      db.cycles.push(cycle);
      pushAudit(db, me, 'CYCLE_CONFIGURED', `Activated cycle: ${cycle.name}`);
      saveStore(db);
      return cycle;
    }
    if (pathname === '/api/admin/attendance/my' && method === 'GET') {
      return db.attendance.filter(a => a.employee_id === me?.id);
    }
    if (pathname === '/api/admin/attendance/checkin' && method === 'POST') {
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toTimeString().slice(0, 8);
      const ex = db.attendance.find(a => a.employee_id === me.id && a.work_date === today);
      if (ex) return { message: `Already logged (${ex.status}) for today` };
      db.attendance.unshift({ employee_id: me.id, work_date: today, check_in: now, check_out: null, working_hours: 0, status: 'Present', remarks: '' });
      pushAudit(db, me, 'ATTENDANCE_CHECKIN', `Checked in at ${now}`);
      saveStore(db);
      return { message: `Checked in at ${now}` };
    }
    if (pathname === '/api/admin/attendance/checkout' && method === 'POST') {
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toTimeString().slice(0, 8);
      const ex = db.attendance.find(a => a.employee_id === me.id && a.work_date === today);
      if (!ex || !ex.check_in) throw new Error('Check in first before checking out');
      ex.check_out = now;
      ex.working_hours = 8;
      pushAudit(db, me, 'ATTENDANCE_CHECKOUT', `Checked out at ${now}`);
      saveStore(db);
      return { message: `Checked out at ${now}` };
    }
    if (pathname === '/api/admin/attendance/leave' && method === 'POST') {
      db.attendance = db.attendance.filter(a => !(a.employee_id === me.id && a.work_date === body.work_date));
      db.attendance.unshift({ employee_id: me.id, work_date: body.work_date, check_in: null, check_out: null, working_hours: 0, status: body.status, remarks: body.remarks || '' });
      pushAudit(db, me, `ATTENDANCE_${body.status.toUpperCase()}`, `Recorded ${body.status} on ${body.work_date}`);
      saveStore(db);
      return { message: `${body.status} recorded for ${body.work_date}` };
    }
    if (pathname === '/api/admin/audit-logs') return db.audit_logs.slice(0, 100);

    // ANALYTICS ROUTES
    if (pathname === '/api/analytics/overview') {
      const totalEmployees = db.users.filter(u => u.role === 'Employee').length;
      const pendingLogs = db.work_logs.filter(w => w.status === 'Pending Approval').length;
      const approvedLogs = db.work_logs.filter(w => w.status === 'Approved').length;
      const rejectedLogs = db.work_logs.filter(w => w.status === 'Rejected').length;
      const totalLogs = db.work_logs.length;
      const myLogs = db.work_logs.filter(w => w.employee_id === me?.id);
      const myScore = Number(myLogs.reduce((s, w) => s + (Number(w.final_score) || 0), 0).toFixed(2));
      const dayMap = {};
      db.work_logs.forEach(w => {
        const d = (w.created_at || new Date().toISOString()).slice(0, 10);
        dayMap[d] = Number(((dayMap[d] || 0) + (Number(w.final_score) || 0)).toFixed(2));
      });
      return {
        platform: { totalEmployees, totalKPIs: db.kpis.length, pendingLogs, approvedLogs, rejectedLogs, totalLogs, complianceRate: totalLogs ? Math.round((approvedLogs / totalLogs) * 100) : 0 },
        personal: {
          my_logs: myLogs.length,
          my_approved: myLogs.filter(w => w.status === 'Approved').length,
          my_pending: myLogs.filter(w => w.status === 'Pending Approval').length,
          my_score: myScore,
          appraisal: calcGrade(myScore)
        },
        statusBreakdown: { approved: approvedLogs, pending: pendingLogs, rejected: rejectedLogs },
        trends: Object.entries(dayMap).map(([day, daily_score]) => ({ day, daily_score })),
        activeCycle: db.cycles.find(c => c.is_active) || db.cycles[0]
      };
    }
    if (pathname === '/api/analytics/leaderboard') {
      const cid = Number(query.get('cycle_id')) || null;
      return db.users.filter(u => u.role === 'Employee').map(u => {
        const logs = db.work_logs.filter(w => w.employee_id === u.id && (!cid || w.cycle_id === cid));
        const approved = logs.filter(w => w.status === 'Approved');
        const total_score = Number(logs.reduce((s, w) => s + (Number(w.final_score) || 0), 0).toFixed(2));
        const avg_kpi_achievement = approved.length ? Number((approved.reduce((s, w) => s + (Number(w.approved_score) || 0), 0) / approved.length).toFixed(1)) : 0;
        return {
          ...u,
          department_name: db.departments.find(d => d.id === u.department_id)?.name || '-',
          total_logs: logs.length,
          approved_logs: approved.length,
          avg_kpi_achievement,
          total_score,
          ...calcGrade(total_score)
        };
      }).sort((a, b) => b.total_score - a.total_score);
    }
    if (pathname === '/api/analytics/departments') {
      const cid = Number(query.get('cycle_id')) || null;
      return db.departments.map(d => {
        const emps = db.users.filter(u => u.department_id === d.id && u.role === 'Employee');
        const empIds = new Set(emps.map(e => e.id));
        const logs = db.work_logs.filter(w => empIds.has(w.employee_id) && (!cid || w.cycle_id === cid));
        const approved = logs.filter(w => w.status === 'Approved');
        const avg_achievement = approved.length ? Number((approved.reduce((s, w) => s + (Number(w.approved_score) || 0), 0) / approved.length).toFixed(1)) : 0;
        const allocated_weightage = db.kpis.filter(k => k.department_id === d.id).reduce((s, k) => s + Number(k.weightage || 0), 0);
        return {
          ...d,
          employee_count: emps.length,
          total_submissions: logs.length,
          approved_submissions: approved.length,
          avg_achievement,
          allocated_weightage
        };
      });
    }
    if (pathname.startsWith('/api/analytics/history/')) {
      const uid = Number(pathname.split('/').pop());
      return db.cycles.map(c => {
        const logs = db.work_logs.filter(w => w.employee_id === uid && w.cycle_id === c.id);
        const cycle_score = Number(logs.reduce((s, w) => s + (Number(w.final_score) || 0), 0).toFixed(2));
        return { ...c, submissions: logs.length, approved_count: logs.filter(w => w.status === 'Approved').length, cycle_score, ...calcGrade(cycle_score) };
      });
    }
    if (pathname.startsWith('/api/analytics/scorecard/')) {
      const uid = Number(pathname.split('/').pop());
      const emp = db.users.find(u => u.id === uid);
      if (!emp) throw new Error('Officer not found');
      const logs = db.work_logs.filter(w => w.employee_id === uid).map(w => {
        const k = db.kpis.find(x => x.id === w.kpi_id) || {};
        return { ...w, kpi_code: k.kpi_code, kpi_title: k.title, target_value: k.target_value, weightage: k.weightage };
      });
      const totalScore = Number(logs.reduce((s, l) => s + (Number(l.final_score) || 0), 0).toFixed(2));
      return {
        employee: {
          ...emp,
          department_name: db.departments.find(d => d.id === emp.department_id)?.name || 'General',
          supervisor_name: db.users.find(s => s.id === emp.supervisor_id)?.name || 'Department Head'
        },
        logs,
        totalScore,
        appraisal: calcGrade(totalScore),
        activeCycle: db.cycles.find(c => c.is_active) || db.cycles[0],
        attendanceDays: db.attendance.filter(a => a.employee_id === uid && a.status === 'Present').length
      };
    }

    // NOTIFICATIONS
    if (pathname === '/api/notifications' && method === 'GET') {
      const items = db.notifications.filter(n => n.user_id === me?.id).slice(0, 25);
      return { items, unreadCount: items.filter(n => !n.is_read).length };
    }
    if (pathname === '/api/notifications/read-all' && method === 'PATCH') {
      db.notifications.filter(n => n.user_id === me?.id).forEach(n => { n.is_read = 1; });
      saveStore(db);
      return { message: 'Marked read' };
    }
    if (pathname.startsWith('/api/notifications/') && method === 'PATCH') {
      const id = Number(pathname.split('/')[3]);
      const item = db.notifications.find(n => n.id === id);
      if (item) item.is_read = 1;
      saveStore(db);
      return { message: 'Marked read' };
    }

    return {};
  },
  async download() {
    const board = await API.request('/api/analytics/leaderboard');
    const lines = ['Employee ID,Name,Department,Designation,Approved Logs,Final Score,Grade'];
    board.forEach(r => lines.push(`"${r.employee_code}","${r.name}","${r.department_name}","${r.designation}",${r.approved_logs},${r.total_score},"${r.grade} - ${r.label}"`));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'workforce-performance-report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
};

function esc(val) {
  return String(val ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[m]));
}

function showToast(msg, isError = false) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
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

function initProtectedPage(pageKey, pageTitle, allowedRoles = ['Employee', 'Supervisor', 'Admin']) {
  applyTheme();
  const user = API.getUser();
  if (!API.getToken() || !user) { window.location.href = 'index.html'; return null; }
  if (!allowedRoles.includes(user.role)) { window.location.href = 'dashboard.html'; return null; }

  const navItems = [
    { key: 'dashboard', label: 'Executive Dashboard', href: 'dashboard.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'kpis', label: 'KPI Registry', href: 'kpis.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'submit', label: 'Work Submission', href: 'submit.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'approvals', label: 'Supervisor Approvals', href: 'approvals.html', roles: ['Supervisor', 'Admin'] },
    { key: 'reports', label: 'Analytics & Scorecards', href: 'reports.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'profile', label: 'Profile & Attendance', href: 'profile.html', roles: ['Employee', 'Supervisor', 'Admin'] },
    { key: 'admin', label: 'Admin Governance', href: 'admin.html', roles: ['Admin'] }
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
        <div style="font-size:0.74rem;color:var(--muted);padding:0 4px;">ID: <strong>${esc(user.employee_code || 'GOV-USR')}</strong></div>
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
    if (badge) { badge.textContent = data.unreadCount; badge.classList.toggle('hidden', data.unreadCount === 0); }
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
  window.location.href = (link || 'dashboard.html').replace(/^\//, '');
}

async function markAllRead() {
  await API.request('/api/notifications/read-all', { method: 'PATCH' });
  loadNotifications();
}

function toggleNotifDrawer() { document.getElementById('notifDrawer')?.classList.toggle('open'); }
function closeGlobalModal() { document.getElementById('globalModal')?.classList.remove('open'); }

function openEvidenceModal(url, title = 'Supporting Document') {
  const modal = document.getElementById('globalModal');
  const body = document.getElementById('globalModalBody');
  const isImg = /^data:image\/|\.(png|jpg|jpeg|gif|webp)$/i.test(url);
  body.innerHTML = `
    <div class="card-title">
      <span>Evidence Preview — ${esc(title)}</span>
      <div class="flex-row">
        <a href="${esc(url)}" download="evidence" class="btn btn-primary btn-sm">Download</a>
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
          <strong>Reporting Manager:</strong> ${esc(data.employee.supervisor_name || 'Department Head')} &nbsp;|&nbsp;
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
  window.location.href = 'index.html';
}

applyTheme();
