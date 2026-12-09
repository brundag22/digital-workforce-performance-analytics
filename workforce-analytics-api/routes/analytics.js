const express = require('express');
const db = require('../db');
const { protect, authorize } = require('../middleware/authMiddleware');
const { calculateGrade } = require('../utils/helpers');

const router = express.Router();

router.get('/overview', protect, (req, res) => {
  try {
    const totalEmployees = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'Employee'").get().c;
    const totalKPIs = db.prepare('SELECT COUNT(*) AS c FROM kpis').get().c;
    const pendingLogs = db.prepare("SELECT COUNT(*) AS c FROM work_logs WHERE status = 'Pending Approval'").get().c;
    const approvedLogs = db.prepare("SELECT COUNT(*) AS c FROM work_logs WHERE status = 'Approved'").get().c;
    const rejectedLogs = db.prepare("SELECT COUNT(*) AS c FROM work_logs WHERE status = 'Rejected'").get().c;
    const totalLogs = db.prepare('SELECT COUNT(*) AS c FROM work_logs').get().c;

    const myStats = db.prepare(
      `SELECT COUNT(*) AS my_logs,
              SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS my_approved,
              SUM(CASE WHEN status = 'Pending Approval' THEN 1 ELSE 0 END) AS my_pending,
              SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) AS my_rejected,
              ROUND(COALESCE(SUM(final_score), 0), 2) AS my_score
       FROM work_logs WHERE employee_id = ?`
    ).get(req.user.id);

    const trends = db.prepare(
      `SELECT strftime('%Y-%m-%d', created_at) AS day,
              ROUND(COALESCE(SUM(final_score), 0), 2) AS daily_score,
              COUNT(*) AS submissions
       FROM work_logs
       GROUP BY day
       ORDER BY day ASC
       LIMIT 12`
    ).all();

    const activeCycle = db.prepare('SELECT * FROM appraisal_cycles WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get();

    res.json({
      platform: {
        totalEmployees,
        totalKPIs,
        pendingLogs,
        approvedLogs,
        rejectedLogs,
        totalLogs,
        complianceRate: totalLogs ? Math.round((approvedLogs / totalLogs) * 100) : 0
      },
      personal: {
        ...myStats,
        appraisal: calculateGrade(myStats.my_score)
      },
      statusBreakdown: { approved: approvedLogs, pending: pendingLogs, rejected: rejectedLogs },
      trends,
      activeCycle
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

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

    res.json(rows.map(r => ({ ...r, ...calculateGrade(r.total_score) })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/departments', protect, (req, res) => {
  try {
    const rows = db.prepare(
      `SELECT d.id, d.name, d.code, d.head_name,
              COUNT(DISTINCT u.id) AS employee_count,
              COUNT(wl.id) AS total_submissions,
              SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_submissions,
              ROUND(COALESCE(AVG(CASE WHEN wl.status = 'Approved' THEN wl.approved_score END), 0), 1) AS avg_achievement,
              ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS total_dept_score,
              COALESCE((SELECT SUM(weightage) FROM kpis WHERE department_id = d.id), 0) AS allocated_weightage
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

router.get('/scorecard/:userId', protect, (req, res) => {
  try {
    const targetId = Number(req.params.userId);
    const emp = db.prepare(
      `SELECT u.id, u.employee_code, u.name, u.email, u.designation, u.role, u.employment_status,
              d.name AS department_name, d.code AS department_code, s.name AS supervisor_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       LEFT JOIN users s ON u.supervisor_id = s.id
       WHERE u.id = ?`
    ).get(targetId);

    if (!emp) return res.status(404).json({ message: 'Employee not found' });

    const logs = db.prepare(
      `SELECT wl.*, k.kpi_code, k.title AS kpi_title, k.category, k.target_value, k.weightage
       FROM work_logs wl
       JOIN kpis k ON wl.kpi_id = k.id
       WHERE wl.employee_id = ?
       ORDER BY wl.created_at DESC`
    ).all(targetId);

    const totalScore = Number(logs.reduce((acc, l) => acc + (Number(l.final_score) || 0), 0).toFixed(2));
    const activeCycle = db.prepare('SELECT * FROM appraisal_cycles WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get();
    const attDays = db.prepare("SELECT COUNT(*) AS c FROM attendance WHERE employee_id = ? AND status = 'Present'").get(targetId).c;

    res.json({
      employee: emp,
      logs,
      totalScore,
      appraisal: calculateGrade(totalScore),
      activeCycle,
      attendanceDays: attDays,
      generatedAt: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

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
