const express = require('express');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { logAudit, notifyRoles } = require('../utils/helpers');

const router = express.Router();

router.get('/', protect, (req, res) => {
  try {
    const { department_id } = req.query;
    const sql = `
      SELECT k.*, d.name AS department_name, d.code AS department_code
      FROM kpis k
      LEFT JOIN departments d ON k.department_id = d.id
      ${department_id ? 'WHERE k.department_id = ?' : ''}
      ORDER BY k.department_id ASC, k.created_at DESC
    `;
    const kpis = department_id ? db.prepare(sql).all(department_id) : db.prepare(sql).all();
    res.json(kpis);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', protect, authorize('Admin', 'Supervisor'), (req, res) => {
  try {
    const {
      category = 'General',
      title,
      description = '',
      department_id = 1,
      target_value,
      weightage,
      evaluation_cycle = 'Quarterly'
    } = req.body;

    if (!title || !target_value || !weightage) {
      return res.status(400).json({ message: 'Title, target value, and weightage are required' });
    }

    const kpiCode = `KPI-${Math.floor(100 + Math.random() * 900)}`;
    const result = db.prepare(
      `INSERT INTO kpis (kpi_code, category, title, description, department_id, target_value, weightage, evaluation_cycle)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(kpiCode, category, title, description, Number(department_id), Number(target_value), Number(weightage), evaluation_cycle);

    const kpi = db.prepare('SELECT * FROM kpis WHERE id = ?').get(Number(result.lastInsertRowid));
    logAudit(req.user, 'KPI_CREATED', `Created ${kpiCode}: ${title} (${weightage}% weightage)`);
    notifyRoles(['Employee'], 'New KPI Assigned', `${kpiCode}: ${title} (${weightage}% weightage) is now active.`, 'info', '/kpis.html');
    res.status(201).json(kpi);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', protect, authorize('Admin'), (req, res) => {
  try {
    db.prepare('DELETE FROM work_logs WHERE kpi_id = ?').run(req.params.id);
    db.prepare('DELETE FROM kpis WHERE id = ?').run(req.params.id);
    logAudit(req.user, 'KPI_DELETED', `Deleted KPI #${req.params.id}`);
    res.json({ message: 'KPI deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
