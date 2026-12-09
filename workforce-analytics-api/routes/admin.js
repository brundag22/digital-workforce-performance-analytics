const express = require('express');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/helpers');

const router = express.Router();

// --- DEPARTMENTS ---
router.get('/departments', protect, (req, res) => {
  const rows = db.prepare('SELECT * FROM departments ORDER BY name ASC').all();
  res.json(rows);
});

router.post('/departments', protect, authorize('Admin'), (req, res) => {
  try {
    const { name, code, head_name = 'Unassigned' } = req.body;
    const result = db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run(name, code.toUpperCase(), head_name);
    logAudit(req.user, 'DEPT_CREATED', `Created department ${name} (${code})`);
    res.status(201).json(db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(result.lastInsertRowid)));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// --- USERS & ROLES ---
router.get('/users', protect, authorize('Admin', 'Supervisor'), (req, res) => {
  const users = db.prepare(
    `SELECT u.id, u.employee_code, u.name, u.email, u.role, u.department_id, u.designation,
            u.contact_details, u.employment_status, d.name AS department_name
     FROM users u
     LEFT JOIN departments d ON u.department_id = d.id
     ORDER BY u.id ASC`
  ).all();
  res.json(users);
});

router.patch('/users/:id', protect, authorize('Admin'), (req, res) => {
  try {
    const { role, department_id, employment_status } = req.body;
    db.prepare(
      `UPDATE users
       SET role = COALESCE(?, role),
           department_id = COALESCE(?, department_id),
           employment_status = COALESCE(?, employment_status)
       WHERE id = ?`
    ).run(role || null, department_id || null, employment_status || null, req.params.id);
    logAudit(req.user, 'ROLE_MODIFIED', `Updated user #${req.params.id} (role=${role || 'unchanged'}, status=${employment_status || 'unchanged'})`);
    res.json({ message: 'User updated' });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// --- APPRAISAL CYCLES ---
router.get('/cycles', protect, (req, res) => {
  res.json(db.prepare('SELECT * FROM appraisal_cycles ORDER BY id DESC').all());
});

router.post('/cycles', protect, authorize('Admin'), (req, res) => {
  try {
    const { name, cycle_type = 'Quarterly', start_date, end_date } = req.body;
    db.prepare('UPDATE appraisal_cycles SET is_active = 0').run();
    const result = db.prepare(
      'INSERT INTO appraisal_cycles (name, cycle_type, start_date, end_date, is_active) VALUES (?, ?, ?, ?, 1)'
    ).run(name, cycle_type, start_date, end_date);
    logAudit(req.user, 'CYCLE_CONFIGURED', `Activated appraisal cycle: ${name}`);
    res.status(201).json(db.prepare('SELECT * FROM appraisal_cycles WHERE id = ?').get(Number(result.lastInsertRowid)));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// --- ATTENDANCE (Optional Integration) ---
router.get('/attendance/my', protect, (req, res) => {
  const records = db.prepare('SELECT * FROM attendance WHERE employee_id = ? ORDER BY work_date DESC LIMIT 14').all(req.user.id);
  res.json(records);
});

router.post('/attendance/checkin', protect, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toTimeString().slice(0, 8);
  const existing = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND work_date = ?').get(req.user.id, today);
  if (existing) return res.json({ message: 'Already checked in today', record: existing });

  db.prepare('INSERT INTO attendance (employee_id, work_date, check_in, status) VALUES (?, ?, ?, ?)').run(req.user.id, today, now, 'Present');
  logAudit(req.user, 'ATTENDANCE_CHECKIN', `Checked in at ${now}`);
  res.status(201).json({ message: 'Checked in', work_date: today, check_in: now });
});

router.post('/attendance/checkout', protect, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toTimeString().slice(0, 8);
  const existing = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND work_date = ?').get(req.user.id, today);
  if (!existing) return res.status(400).json({ message: 'Check in first before checking out' });

  const [h1, m1] = existing.check_in.split(':').map(Number);
  const [h2, m2] = now.split(':').map(Number);
  const hours = Math.max(0, Number(((h2 * 60 + m2 - (h1 * 60 + m1)) / 60).toFixed(2)));

  db.prepare('UPDATE attendance SET check_out = ?, working_hours = ? WHERE id = ?').run(now, hours, existing.id);
  logAudit(req.user, 'ATTENDANCE_CHECKOUT', `Checked out at ${now} (${hours} hrs)`);
  res.json({ message: 'Checked out', check_out: now, working_hours: hours });
});

// --- AUDIT LOGS ---
router.get('/audit-logs', protect, authorize('Admin', 'Supervisor'), (req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
  res.json(logs);
});

module.exports = router;
