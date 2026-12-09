const express = require('express');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { calculateGrade } = require('../utils/helpers');

const router = express.Router();

// Dashboard Overview Stats (Role-aware)
router.get('/overview', protect, (req, res) => {
  try {
    const totalEmployees = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'Employee'").get().c;
    const totalKPIs = db.prepare('SELECT COUNT(*) AS c FROM kpis').get().c;
    const pendingLogs = db.prepare("SELECT COUNT(*) AS c FROM work_logs WHERE status = 'Pending Approval'").get().c;
    const approvedLogs = db.prepare("SELECT COUNT(*) AS c FROM work_logs WHERE status = 'Approved'").get().c;
    const totalLogs = db.prepare('SELECT COUNT(*) AS c FROM work_logs').get().c;

    const myStats = db.prepare(
      `SELECT COUNT(*) AS my_logs,
              SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS my_approved,
              SUM(CASE WHEN status = 'Pending Approval' THEN 1 ELSE 0 END) AS my_pending,
              ROUND(COALESCE(SUM(final_score), 0), 2) AS my_score
       FROM work_logs WHERE employee_id = ?`
    ).get(req.user.id);

    const activeCycle = db.prepare('SELECT * FROM appraisal_cycles WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get();

    res.json({
      platform: {
        totalEmployees,
        totalKPIs,
        pendingLogs,
        approvedLogs,
        complianceRate: totalLogs ? Math.round((approvedLogs / totalLogs) * 100) : 0
      },
      personal: {
        ...myStats,
        appraisal: calculateGrade(myStats.my_score)
      },
      activeCycle
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Employee Performance Leaderboard + Automated Appraisal Grade
router.get('/leaderboard', protect, (req, res) => {
  try {
    const rows = db.prepare(
      `SELECT u.id, u.employee_code, u.name, u.email, u.designation,
              d.name AS department_name,
              COUNT(wl.id) AS total_logs,
              SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_logs,
              ROUND(COALESCE(AVG(CASE WHEN wl.status = 'Approved' THEN wl.approved_score END), 0), 1) AS avg_kpi_achievement,
              ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS total_score
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       LEFT JOIN work_logs wl ON u.id = wl.employee_id
       WHERE u.role = 'Employee'
       GROUP BY u.id
       ORDER BY total_score DESC`
    ).all();

    const enriched = rows.map(r => ({
      ...r,
      ...calculateGrade(r.total_score)
    }));

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Department Comparison Analytics
router.get('/departments', protect, (req, res) => {
  try {
    const rows = db.prepare(
      `SELECT d.id, d.name, d.code,
              COUNT(DISTINCT u.id) AS employee_count,
              COUNT(wl.id) AS total_submissions,
              SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_submissions,
              ROUND(COALESCE(AVG(CASE WHEN wl.status = 'Approved' THEN wl.approved_score END), 0), 1) AS avg_achievement,
              ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS total_dept_score
       FROM departments d
       LEFT JOIN users u ON d.id = u.department_id AND u.role = 'Employee'
       LEFT JOIN work_logs wl ON u.id = wl.employee_id
       GROUP BY d.id
       ORDER BY avg_achievement DESC`
    ).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Export CSV (Excel-compatible Report)
router.get('/export/csv', protect, authorize('Supervisor', 'Admin'), (req, res) => {
  try {
    const rows = db.prepare(
      `SELECT u.employee_code, u.name, d.name AS department, u.designation,
              COUNT(wl.id) AS total_logs,
              SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_logs,
              ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS final_score
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       LEFT JOIN work_logs wl ON u.id = wl.employee_id
       WHERE u.role = 'Employee'
       GROUP BY u.id
       ORDER BY final_score DESC`
    ).all();

    const header = 'Employee Code,Name,Department,Designation,Total Logs,Approved Logs,Final Score,Grade\n';
    const body = rows.map(r => {
      const g = calculateGrade(r.final_score);
      return `"${r.employee_code}","${r.name}","${r.department || ''}","${r.designation}",${r.total_logs},${r.approved_logs},${r.final_score},"${g.grade} - ${g.label}"`;
    }).join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="workforce-performance-report.csv"');
    res.send(header + body);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
