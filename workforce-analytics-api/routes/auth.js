const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { protect } = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/helpers');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'workforce_dev_secret_2026';

router.post('/register', async (req, res) => {
  try {
    const {
      name, email, password,
      role = 'Employee',
      department_id = 1,
      designation = 'Officer',
      contact_details = '',
      supervisor_id = null
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) return res.status(400).json({ message: 'User already exists' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const empCode = `GOV-${role.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    const result = db.prepare(
      `INSERT INTO users (employee_code, name, email, password, role, department_id, designation, contact_details, supervisor_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(empCode, name, email, hashedPassword, role, department_id, designation, contact_details, supervisor_id);

    const userId = Number(result.lastInsertRowid);
    const userPayload = { id: userId, name, email, role, department_id };
    const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '7d' });

    logAudit(userPayload, 'USER_REGISTER', `Registered account ${email} as ${role}`);
    res.status(201).json({ token, user: { ...userPayload, employee_code: empCode, designation } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = db.prepare(
      `SELECT u.*, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.email = ?`
    ).get(email);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const payload = { id: user.id, name: user.name, email: user.email, role: user.role, department_id: user.department_id };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });

    logAudit(payload, 'USER_LOGIN', `Logged in from portal`);
    res.json({
      token,
      user: {
        id: user.id,
        employee_code: user.employee_code,
        name: user.name,
        email: user.email,
        role: user.role,
        department_id: user.department_id,
        department_name: user.department_name,
        designation: user.designation,
        contact_details: user.contact_details,
        employment_status: user.employment_status
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/me', protect, (req, res) => {
  const user = db.prepare(
    `SELECT u.id, u.employee_code, u.name, u.email, u.role, u.department_id, u.designation,
            u.contact_details, u.employment_status, u.created_at,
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
  logAudit(req.user, 'PROFILE_UPDATE', 'Updated personal profile details');
  res.json({ message: 'Profile updated successfully' });
});

module.exports = router;
