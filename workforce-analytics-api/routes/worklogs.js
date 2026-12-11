const express = require('express');
const multer = require('multer');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { logAudit, notifyUser, notifyRoles } = require('../utils/helpers');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

router.post('/', protect, authorize('Employee', 'Supervisor', 'Admin'), upload.single('evidence'), (req, res) => {
  try {
    const { kpi_id, task_description, achieved_value, evidence_url = null } = req.body;
    if (!kpi_id || !task_description || achieved_value === undefined) {
      return res.status(400).json({ message: 'KPI, task description, and achieved value are required' });
    }

    const kpi = db.prepare('SELECT title, kpi_code FROM kpis WHERE id = ?').get(Number(kpi_id));
    if (!kpi) return res.status(404).json({ message: 'Selected KPI not found' });

    const submitter = db.prepare('SELECT id, name, role, supervisor_id FROM users WHERE id = ?').get(req.user.id);
    const activeCycle = db.prepare('SELECT id FROM appraisal_cycles WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get();
    const finalEvidence = req.file ? `/uploads/${req.file.filename}` : evidence_url;

    const result = db.prepare(
      `INSERT INTO work_logs (employee_id, kpi_id, cycle_id, task_description, achieved_value, evidence_url)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(req.user.id, Number(kpi_id), activeCycle?.id || null, task_description, Number(achieved_value), finalEvidence);

    const log = db.prepare('SELECT * FROM work_logs WHERE id = ?').get(Number(result.lastInsertRowid));
    logAudit(submitter, 'WORKLOG_SUBMITTED', `Submitted log #${log.id} for ${kpi.kpi_code}`);

    if (submitter?.supervisor_id) {
      notifyUser(submitter.supervisor_id, 'Team Work Log Submitted', `${submitter.name} submitted evidence for ${kpi.kpi_code}.`, 'warning', '/approvals.html');
    } else {
      notifyRoles(['Supervisor', 'Admin'], 'New Work Log Submitted', `${submitter.name} submitted evidence for ${kpi.kpi_code}.`, 'warning', '/approvals.html');
    }

    res.status(201).json(log);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/my', protect, (req, res) => {
  try {
    const logs = db.prepare(
      `SELECT wl.*, k.kpi_code, k.title AS kpi_title, k.category, k.target_value, k.weightage, k.evaluation_cycle,
              c.name AS cycle_name, r.name AS reviewer_name
       FROM work_logs wl
       JOIN kpis k ON wl.kpi_id = k.id
       LEFT JOIN appraisal_cycles c ON wl.cycle_id = c.id
       LEFT JOIN users r ON wl.reviewed_by = r.id
       WHERE wl.employee_id = ?
       ORDER BY wl.created_at DESC`
    ).all(req.user.id);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', protect, authorize('Supervisor', 'Admin'), (req, res) => {
  try {
    const { status, scope } = req.query;
    const conditions = [];
    const params = [];

    if (status) {
      conditions.push('wl.status = ?');
      params.push(status);
    }
    if (scope === 'team') {
      conditions.push('u.supervisor_id = ?');
      params.push(req.user.id);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT wl.*, u.name AS employee_name, u.employee_code, u.designation, u.supervisor_id,
             d.name AS department_name, k.kpi_code, k.title AS kpi_title, k.target_value, k.weightage
      FROM work_logs wl
      JOIN users u ON wl.employee_id = u.id
      LEFT JOIN departments d ON u.department_id = d.id
      JOIN kpis k ON wl.kpi_id = k.id
      ${whereClause}
      ORDER BY CASE WHEN wl.status = 'Pending Approval' THEN 0 ELSE 1 END, wl.created_at DESC
    `;
    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/review', protect, authorize('Supervisor', 'Admin'), (req, res) => {
  try {
    const { status, supervisor_remarks = '' } = req.body;
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be Approved or Rejected' });
    }

    const reviewer = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.user.id);
    const log = db.prepare(
      `SELECT wl.*, k.target_value, k.weightage, k.title AS kpi_title, k.kpi_code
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

    logAudit(reviewer, `WORKLOG_${status.toUpperCase()}`, `${status} log #${req.params.id} (Weighted score: ${finalScore})`);
    notifyUser(
      log.employee_id,
      `Work Log ${status}`,
      `${log.kpi_code} (${log.kpi_title}) was ${status.toLowerCase()} by ${reviewer.name}. Score: ${finalScore} pts.`,
      status === 'Approved' ? 'success' : 'danger',
      '/submit.html'
    );

    res.json(db.prepare('SELECT * FROM work_logs WHERE id = ?').get(req.params.id));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
