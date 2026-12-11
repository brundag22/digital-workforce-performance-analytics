const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { protect } = require('../middleware/authMiddleware');
const { logAudit, notifyUser } = require('../utils/helpers');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'workforce_dev_secret_2026';

router.get('/setup-status', (req, res) => {
  try {
    const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const departments = db.prepare('SELECT id, name, code FROM departments ORDER BY id ASC').all();
    res.json({ needsSetup: userCount === 0, userCount, departments });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const role = ['Employee', 'Supervisor', 'Admin'].includes(req.body.role) ? req.body.role : 'Employee';
    const designation = String(req.body.designation || 'Officer').trim() || 'Officer';
    const contact_details = String(req.body.contact_details || '').trim();

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
    if (existing) return res.status(400).json({ message: 'An account with this email already exists' });

    let deptId = Number(req.body.department_id) || null;
    if (deptId && !db.prepare('SELECT id FROM departments WHERE id = ?').get(deptId)) deptId = null;
    if (!deptId) {
      const firstDept = db.prepare('SELECT id FROM departments ORDER BY id ASC LIMIT 1').get();
      deptId = firstDept ? firstDept.id : null;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const empCode = `GOV-${role.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    const result = db.prepare(
      `INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(empCode, name, email, hashedPassword, role, deptId, designation, contact_details);

    const userId = Number(result.lastInsertRowid);
    const deptRow = deptId ? db.prepare('SELECT name FROM departments WHERE id = ?').get(deptId) : null;
    const userPayload = {
      id: userId,
      employee_code: empCode,
      name,
      email,
      role,
      department_id: deptId,
      department_name: deptRow?.name || 'General',
      designation,
      contact_details,
      employment_status: 'Active'
    };

    const token = jwt.sign({ id: userId, role }, JWT_SECRET, { expiresIn: '7d' });
    logAudit(userPayload, 'USER_REGISTER', `Registered ${email} (${empCode}) as ${role}`);
    notifyUser(userId, 'Workspace Initialized', `Welcome ${name}. Your ${role} workspace (${empCode}) is ready.`, 'success', '/dashboard.html');

    res.status(201).json({ token, user: userPayload });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const user = db.prepare(
      `SELECT u.*, d.name AS department_name, s.name AS manager_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       LEFT JOIN users s ON u.supervisor_id = s.id
       WHERE LOWER(u.email) = ?`
    ).get(email);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    const userPayload = {
      id: user.id,
      employee_code: user.employee_code,
      name: user.name,
      email: user.email,
      role: user.role,
      department_id: user.department_id,
      department_name: user.department_name || 'General',
      designation: user.designation,
      contact_details: user.contact_details,
      employment_status: user.employment_status,
      manager_name: user.manager_name
    };

    logAudit(userPayload, 'USER_LOGIN', 'Signed into portal');
    res.json({ token, user: userPayload });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/me', protect, (req, res) => {
  const user = db.prepare(
    `SELECT u.id, u.employee_code, u.name, u.email, u.role, u.department_id, u.designation,
            u.contact_details, u.employment_status, u.supervisor_id, u.created_at,
            d.name AS department_name, s.name AS manager_name
     FROM users u
     LEFT JOIN departments d ON u.department_id = d.id
     LEFT JOIN users s ON u.supervisor_id = s.id
     WHERE u.id = ?`
  ).get(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json(user);
});

router.patch('/me', protect, (req, res) => {
  const { name, designation, contact_details } = req.body;
  db.prepare(
    'UPDATE users SET name = COALESCE(?, name), designation = COALESCE(?, designation), contact_details = COALESCE(?, contact_details) WHERE id = ?'
  ).run(name || null, designation || null, contact_details || null, req.user.id);
  const current = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
  logAudit(current, 'PROFILE_UPDATE', 'Updated personal profile details');
  res.json({ message: 'Profile updated successfully' });
});

module.exports = router;
