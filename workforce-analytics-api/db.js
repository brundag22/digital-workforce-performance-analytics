const { DatabaseSync } = require('node:sqlite');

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
    remarks TEXT DEFAULT '',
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

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info',
    link TEXT DEFAULT '/dashboard.html',
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

// Seed structural master data only (Departments, Active Cycle, Baseline KPIs) — Zero pre-built users
const deptCount = db.prepare('SELECT COUNT(*) AS count FROM departments').get().count;
if (deptCount === 0) {
  db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run('Revenue & Citizen Services', 'REV', 'Department Head');
  db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run('Public Works & Infrastructure', 'PWD', 'Department Head');
  db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run('Digital Governance & IT', 'DIT', 'Department Head');

  db.prepare(`INSERT INTO appraisal_cycles (name, cycle_type, start_date, end_date, is_active) VALUES (?, ?, ?, ?, 1)`)
    .run('Q4 2026 Performance Cycle', 'Quarterly', '2026-10-01', '2026-12-31');

  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-001', 'Service Delivery', 'Timely Certificate Processing', 'Process citizen income and caste applications within 48-hour SLA', 1, 50, 40, 'Quarterly');
  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-002', 'Citizen Satisfaction', 'Grievance Resolution Rate', 'Resolve public portal complaints with verified closure', 1, 30, 35, 'Quarterly');
  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-003', 'Compliance', 'Field Inspection Audits', 'Complete ward infrastructure verification reports accurately', 2, 20, 50, 'Monthly');
  db.prepare(`INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('KPI-004', 'Digital Operations', 'Portal Uptime & Ticket SLA', 'Resolve district portal support tickets under 4 hours', 3, 40, 50, 'Quarterly');
}

console.log('[DB] Workforce SQLite enterprise database ready');
module.exports = db;
