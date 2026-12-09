const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const db = new DatabaseSync('./workforce.db');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    code TEXT UNIQUE NOT NULL,
    head_name TEXT DEFAULT 'Unassigned',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'Employee' CHECK(role IN ('Employee', 'Supervisor', 'Admin')),
    department_id INTEGER,
    designation TEXT DEFAULT 'Officer',
    contact_details TEXT DEFAULT '',
    employment_status TEXT DEFAULT 'Active' CHECK(employment_status IN ('Active', 'On Leave', 'Inactive')),
    supervisor_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (department_id) REFERENCES departments(id),
    FOREIGN KEY (supervisor_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS appraisal_cycles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    cycle_type TEXT DEFAULT 'Quarterly' CHECK(cycle_type IN ('Monthly', 'Quarterly', 'Annual')),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS kpis (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kpi_code TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    department_id INTEGER,
    target_value REAL NOT NULL,
    weightage REAL NOT NULL,
    evaluation_cycle TEXT DEFAULT 'Quarterly' CHECK(evaluation_cycle IN ('Monthly', 'Quarterly', 'Annual')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (department_id) REFERENCES departments(id)
  );

  CREATE TABLE IF NOT EXISTS work_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    kpi_id INTEGER NOT NULL,
    cycle_id INTEGER,
    task_description TEXT NOT NULL,
    achieved_value REAL NOT NULL,
    evidence_url TEXT,
    status TEXT DEFAULT 'Pending Approval' CHECK(status IN ('Pending Approval', 'Approved', 'Rejected')),
    supervisor_remarks TEXT DEFAULT '',
    approved_score REAL DEFAULT 0,
    final_score REAL DEFAULT 0,
    reviewed_by INTEGER,
    reviewed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (employee_id) REFERENCES users(id),
    FOREIGN KEY (kpi_id) REFERENCES kpis(id),
    FOREIGN KEY (cycle_id) REFERENCES appraisal_cycles(id),
    FOREIGN KEY (reviewed_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    work_date TEXT NOT NULL,
    check_in TEXT,
    check_out TEXT,
    working_hours REAL DEFAULT 0,
    status TEXT DEFAULT 'Present' CHECK(status IN ('Present', 'Half-Day', 'Leave', 'Absent')),
    UNIQUE(employee_id, work_date),
    FOREIGN KEY (employee_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    user_name TEXT,
    role TEXT,
    action TEXT NOT NULL,
    details TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Seed initial demo data if database is empty
const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
if (userCount === 0) {
  const hash = bcrypt.hashSync('Password@123', 10);

  db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run('Revenue & Citizen Services', 'REV', 'Dr. Rajesh Kulkarni');
  db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run('Public Works & Infrastructure', 'PWD', 'Ananya Deshmukh');
  db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run('Digital Governance & IT', 'DIT', 'Vikram Nair');

  db.prepare(`INSERT INTO appraisal_cycles (name, cycle_type, start_date, end_date, is_active) VALUES (?, ?, ?, ?, 1)`)
    .run('Q4 2026 Performance Cycle', 'Quarterly', '2026-10-01', '2026-12-31');

  // Seed Admin, Supervisor, Employees (Password for all: Password@123)
  db.prepare(`INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('GOV-ADM-001', 'System Administrator', 'admin@gov.in', hash, 'Admin', 3, 'Director of Analytics', '+91 98000 00001');

  const supRes = db.prepare(`INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('GOV-SUP-001', 'Meera Sharma', 'supervisor@gov.in', hash, 'Supervisor', 1, 'Senior Department Supervisor', '+91 98000 00002');

  const supId = Number(supRes.lastInsertRowid);

  const emp1 = db.prepare(`INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details, supervisor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('GOV-EMP-101', 'Arjun Rao', 'employee@gov.in', hash, 'Employee', 1, 'Field Verification Officer', '+91 98000 00003', supId);

  const emp2 = db.prepare(`INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details, supervisor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('GOV-EMP-102', 'Priya Menon', 'priya@gov.in', hash, 'Employee', 2, 'Junior Civil Analyst', '+91 98000 00004', supId);

  // Seed KPIs
  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-001', 'Service Delivery', 'Timely Certificate Processing', 'Process citizen applications within SLA timeline', 1, 50, 40, 'Quarterly');
  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-002', 'Citizen Satisfaction', 'Grievance Resolution Rate', 'Resolve public complaints with verified closure', 1, 30, 35, 'Quarterly');
  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-003', 'Compliance', 'Field Inspection Audits', 'Complete on-site verification reports accurately', 2, 20, 25, 'Monthly');

  // Seed sample work logs
  db.prepare(`INSERT INTO work_logs (employee_id, kpi_id, cycle_id, task_description, achieved_value, status, supervisor_remarks, approved_score, final_score, reviewed_by, reviewed_at) VALUES (?, ?, 1, ?, ?, 'Approved', ?, 92, 36.8, ?, CURRENT_TIMESTAMP)`)
    .run(Number(emp1.lastInsertRowid), 1, 'Processed 46 income & caste certificates ahead of SLA.', 46, 'Consistent turnaround time.', supId);

  db.prepare(`INSERT INTO work_logs (employee_id, kpi_id, cycle_id, task_description, achieved_value, status, supervisor_remarks, approved_score, final_score, reviewed_by, reviewed_at) VALUES (?, ?, 1, ?, ?, 'Approved', ?, 90, 31.5, ?, CURRENT_TIMESTAMP)`)
    .run(Number(emp1.lastInsertRowid), 2, 'Resolved 27 citizen portal grievances with feedback logs.', 27, 'Strong citizen rating.', supId);

  db.prepare(`INSERT INTO work_logs (employee_id, kpi_id, cycle_id, task_description, achieved_value, status) VALUES (?, ?, 1, ?, ?, 'Pending Approval')`)
    .run(Number(emp2.lastInsertRowid), 3, 'Completed 18 ward-level infrastructure inspection audits.', 18);

  db.prepare(`INSERT INTO audit_logs (user_id, user_name, role, action, details) VALUES (1, 'System Administrator', 'Admin', 'SYSTEM_INIT', 'Database initialized with default departments, users, and KPIs')`).run();
}

console.log('[DB] Workforce SQLite database ready');
module.exports = db;
