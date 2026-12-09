const express = require('express');
const multer = require('multer');
const path = require('path');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/helpers');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// Submit work log (supports file upload via multipart/form-data OR JSON evidence_url)
router.post('/', protect, authorize('Employee', 'Supervisor', 'Admin'), upload.single('evidence'), (req, res) => {
  try {
    const { kpi_id, task_description, achieved_value, evidence_url = null } = req.body;
    if (!kpi_id || !task_description || achieved_value === undefined) {
      return res.status(400).json({ message: 'KPI, task description, and achieved value are required' });
    }

    const activeCycle = db.prepare('SELECT id FROM appraisal_cycles WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get();
    const finalEvidence = req.file ? `/uploads/${req.file.filename}` : evidence_url;

    const result = db.prepare(
      `INSERT INTO work_logs (employee_id, kpi_id, cycle_id, task_description, achieved_value, evidence_url)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(req.user.id, Number(kpi_id), activeCycle?.id || null, task_description, Number(achieved_value), finalEvidence);

    const log = db.prepare('SELECT * FROM work_logs WHERE id = ?').get(Number(result.lastInsertRowid));
    logAudit(req.user, 'WORKLOG_SUBMITTED', `Submitted work log #${log.id} for KPI #${kpi_id}`);
    res.status(201).json(log);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Employee: View own work logs
router.get('/my', protect, (req, res) => {
  try {
    const logs = db.prepare(
      `SELECT wl.*, k.kpi_code, k.title AS kpi_title, k.category, k.target_value, k.weightage, k.evaluation_cycle
       FROM work_logs wl
       JOIN kpis k ON wl.kpi_id = k.id
       WHERE wl.employee_id = ?
       ORDER BY wl.created_at DESC`
    ).all(req.user.id);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Supervisor/Admin: View all work logs
router.get('/', protect, authorize('Supervisor', 'Admin'), (req, res) => {
  try {
    const { status } = req.query;
    const sql = `
      SELECT wl.*, u.name AS employee_name, u.employee_code, d.name AS department_name,
             k.kpi_code, k.title AS kpi_title, k.target_value, k.weightage
      FROM work_logs wl
      JOIN users u ON wl.employee_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      JOIN kpis k ON wl.kpi_id = k.id
      ${status ? 'WHERE wl.status = ?' : ''}
      ORDER BY wl.created_at DESC
    `;
    const logs = status ? db.prepare(sql).all(status) : db.prepare(sql).all();
    res.json(logs);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Supervisor/Admin: Approve or Reject a work log & calculate weighted score
router.patch('/:id/review', protect, authorize('Supervisor', 'Admin'), (req, res) => {
  try {
    const { status, supervisor_remarks = '' } = req.body;
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be Approved or Rejected' });
    }

    const log = db.prepare(
      `SELECT wl.*, k.target_value, k.weightage
       FROM work_logs wl
       JOIN kpis k ON wl.kpi_id = k.id
       WHERE wl.id = ?`
    ).get(req.params.id);

    if (!log) return res.status(404).json({ message: 'Work log not found' });

    const achievementPct = log.target_value > 0
      ? Number(Math.min((log.achieved_value / log.target_value) * 100, 100).toFixed(1))
      : 0;

    const approvedScore = status === 'Approved' ? achievementPct : 0;
    const finalScore = status === 'Approved'
      ? Number(((achievementPct / 100) * log.weightage).toFixed(2))
      : 0;

    db.prepare(
      `UPDATE work_logs
       SET status = ?, supervisor_remarks = ?, approved_score = ?, final_score = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(status, supervisor_remarks, approvedScore, finalScore, req.user.id, req.params.id);

    logAudit(req.user, `WORKLOG_${status.toUpperCase()}`, `${status} log #${req.params.id} (Weighted score: ${finalScore})`);
    const updated = db.prepare('SELECT * FROM work_logs WHERE id = ?').get(req.params.id);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
