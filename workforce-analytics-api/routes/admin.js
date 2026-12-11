const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { logAudit, notifyUser } = require('../utils/helpers');

const router = express.Router();

router.get('/departments', protect, (req, res) => {
  res.json(db.prepare('SELECT * FROM departments ORDER BY name ASC').all());
});

router.post('/departments', protect, authorize('Admin'), (req, res) => {
  try {
    const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
    const { name, code, head_name = 'Unassigned' } = req.body;
    const result = db.prepare('INSERT INTO departments (name, code, head_name) VALUES (?, ?, ?)').run(name, code.toUpperCase(), head_name);
    logAudit(actor, 'DEPT_CREATED', `Created department ${name} (${code.toUpperCase()})`);
    res.status(201).json(db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(result.lastInsertRowid)));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/users', protect, authorize('Admin', 'Supervisor'), (req, res) => {
  const users = db.prepare(
    `SELECT u.id, u.employee_code, u.name, u.email, u.role, u.department_id, u.designation,
            u.contact_details, u.employment_status, u.supervisor_id,
            d.name AS department_name, s.name AS manager_name
     FROM users u
     LEFT JOIN departments d ON u.department_id = d.id
     LEFT JOIN users s ON u.supervisor_id = s.id
     ORDER BY u.id ASC`
  ).all();
  res.json(users);
});

router.post('/users', protect, authorize('Admin'), async (req, res) => {
  try {
    const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const role = ['Employee', 'Supervisor', 'Admin'].includes(req.body.role) ? req.body.role : 'Employee';
    const department_id = Number(req.body.department_id) || 1;
    const designation = String(req.body.designation || 'Officer').trim();
    const contact_details = String(req.body.contact_details || '').trim();
    const supervisor_id = req.body.supervisor_id ? Number(req.body.supervisor_id) : null;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and initial password are required' });
    }
    if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email)) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const hashed = await bcrypt.hash(password, 10);
    const empCode = `GOV-${role.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    const result = db.prepare(
      `INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details, supervisor_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(empCode, name, email, hashed, role, department_id, designation, contact_details, supervisor_id);

    const newId = Number(result.lastInsertRowid);
    logAudit(actor, 'STAFF_ONBOARDED', `Onboarded ${name} (${empCode}) as ${role}`);
    notifyUser(newId, 'Account Provisioned', `Welcome ${name}. Your account (${empCode}) was created by ${actor.name}.`, 'info', '/profile.html');
    res.status(201).json({ id: newId, employee_code: empCode, name, email, role });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.patch('/users/:id', protect, authorize('Admin'), (req, res) => {
  try {
    const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
    const { role, department_id, employment_status, supervisor_id } = req.body;
    const supVal = supervisor_id === '' ? null : (supervisor_id !== undefined ? Number(supervisor_id) : undefined);

    db.prepare(
      `UPDATE users
       SET role = COALESCE(?, role),
           department_id = COALESCE(?, department_id),
           employment_status = COALESCE(?, employment_status)
       WHERE id = ?`
    ).run(role || null, department_id ? Number(department_id) : null, employment_status || null, req.params.id);

    if (supVal !== undefined) {
      db.prepare('UPDATE users SET supervisor_id = ? WHERE id = ?').run(supVal, req.params.id);
    }

    logAudit(actor, 'USER_GOVERNANCE_UPDATE', `Updated user #${req.params.id} (role=${role || '-'}, status=${employment_status || '-'})`);
    res.json({ message: 'User updated' });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/cycles', protect, (req, res) => {
  res.json(db.prepare('SELECT * FROM appraisal_cycles ORDER BY id DESC').all());
});

router.post('/cycles', protect, authorize('Admin'), (req, res) => {
  try {
    const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
    const { name, cycle_type = 'Quarterly', start_date, end_date } = req.body;
    db.prepare('UPDATE appraisal_cycles SET is_active = 0').run();
    const result = db.prepare(
      'INSERT INTO appraisal_cycles (name, cycle_type, start_date, end_date, is_active) VALUES (?, ?, ?, ?, 1)'
    ).run(name, cycle_type, start_date, end_date);
    logAudit(actor, 'CYCLE_CONFIGURED', `Activated ${cycle_type} cycle: ${name}`);
    res.status(201).json(db.prepare('SELECT * FROM appraisal_cycles WHERE id = ?').get(Number(result.lastInsertRowid)));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/attendance/my', protect, (req, res) => {
  res.json(db.prepare('SELECT * FROM attendance WHERE employee_id = ? ORDER BY work_date DESC LIMIT 20').all(req.user.id));
});

router.post('/attendance/checkin', protect, (req, res) => {
  const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toTimeString().slice(0, 8);
  const existing = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND work_date = ?').get(req.user.id, today);
  if (existing) return res.json({ message: `Already logged (${existing.status}) for today`, record: existing });

  db.prepare('INSERT INTO attendance (employee_id, work_date, check_in, status) VALUES (?, ?, ?, ?)').run(req.user.id, today, now, 'Present');
  logAudit(actor, 'ATTENDANCE_CHECKIN', `Checked in at ${now}`);
  res.status(201).json({ message: `Checked in at ${now}`, work_date: today, check_in: now });
});

router.post('/attendance/checkout', protect, (req, res) => {
  const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toTimeString().slice(0, 8);
  const existing = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND work_date = ?').get(req.user.id, today);
  if (!existing || !existing.check_in) return res.status(400).json({ message: 'Check in first before checking out' });

  const [h1, m1] = existing.check_in.split(':').map(Number);
  const [h2, m2] = now.split(':').map(Number);
  const hours = Math.max(0, Number(((h2 * 60 + m2 - (h1 * 60 + m1)) / 60).toFixed(2)));

  db.prepare('UPDATE attendance SET check_out = ?, working_hours = ? WHERE id = ?').run(now, hours, existing.id);
  logAudit(actor, 'ATTENDANCE_CHECKOUT', `Checked out at ${now} (${hours} hrs)`);
  res.json({ message: `Checked out (${hours} hrs logged)`, check_out: now, working_hours: hours });
});

router.post('/attendance/leave', protect, (req, res) => {
  try {
    const actor = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
    const { work_date, status = 'Leave', remarks = '' } = req.body;
    if (!work_date || !['Leave', 'Absent', 'Half-Day'].includes(status)) {
      return res.status(400).json({ message: 'Valid date and status (Leave, Absent, Half-Day) required' });
    }
    db.prepare(
      `INSERT INTO attendance (employee_id, work_date, status, remarks)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(employee_id, work_date) DO UPDATE SET status = excluded.status, remarks = excluded.remarks`
    ).run(req.user.id, work_date, status, remarks);

    logAudit(actor, `ATTENDANCE_${status.toUpperCase()}`, `Recorded ${status} on ${work_date}: ${remarks}`);
    res.status(201).json({ message: `${status} recorded for ${work_date}` });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/audit-logs', protect, authorize('Admin', 'Supervisor'), (req, res) => {
  res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all());
});

module.exports = router;
