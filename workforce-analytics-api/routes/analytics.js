const express = require('express');
const xlsxModule = require('node-xlsx');
const xlsx = xlsxModule.default || xlsxModule;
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
    const { cycle_id } = req.query;
    const joinFilter = cycle_id ? 'AND wl.cycle_id = ?' : '';
    const sql = `
      SELECT u.id, u.employee_code, u.name, u.email, u.designation,
             d.name AS department_name, s.name AS manager_name,
             COUNT(wl.id) AS total_logs,
             SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_logs,
             ROUND(COALESCE(AVG(CASE WHEN wl.status = 'Approved' THEN wl.approved_score END), 0), 1) AS avg_kpi_achievement,
             ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS total_score
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN users s ON u.supervisor_id = s.id
      LEFT JOIN work_logs wl ON u.id = wl.employee_id ${joinFilter}
      WHERE u.role = 'Employee'
      GROUP BY u.id
      ORDER BY total_score DESC
    `;
    const rows = cycle_id ? db.prepare(sql).all(Number(cycle_id)) : db.prepare(sql).all();
    res.json(rows.map(r => ({ ...r, ...calculateGrade(r.total_score) })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/departments', protect, (req, res) => {
  try {
    const { cycle_id } = req.query;
    const joinFilter = cycle_id ? 'AND wl.cycle_id = ?' : '';
    const sql = `
      SELECT d.id, d.name, d.code, d.head_name,
             COUNT(DISTINCT u.id) AS employee_count,
             COUNT(wl.id) AS total_submissions,
             SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_submissions,
             ROUND(COALESCE(AVG(CASE WHEN wl.status = 'Approved' THEN wl.approved_score END), 0), 1) AS avg_achievement,
             ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS total_dept_score,
             COALESCE((SELECT SUM(weightage) FROM kpis WHERE department_id = d.id), 0) AS allocated_weightage
      FROM departments d
      LEFT JOIN users u ON d.id = u.department_id AND u.role = 'Employee'
      LEFT JOIN work_logs wl ON u.id = wl.employee_id ${joinFilter}
      GROUP BY d.id
      ORDER BY avg_achievement DESC
    `;
    const rows = cycle_id ? db.prepare(sql).all(Number(cycle_id)) : db.prepare(sql).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/history/:userId', protect, (req, res) => {
  try {
    const uid = Number(req.params.userId);
    const cycles = db.prepare(
      `SELECT c.id, c.name, c.cycle_type, c.start_date, c.end_date,
              COUNT(wl.id) AS submissions,
              SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_count,
              ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS cycle_score
       FROM appraisal_cycles c
       LEFT JOIN work_logs wl ON c.id = wl.cycle_id AND wl.employee_id = ?
       GROUP BY c.id
       ORDER BY c.id ASC`
    ).all(uid);

    res.json(cycles.map(c => ({ ...c, ...calculateGrade(c.cycle_score) })));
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

    if (!emp) return res.status(404).json({ message: 'Officer not found' });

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

// Multi-sheet Excel (.xlsx) Export via node-xlsx
router.get('/export/xlsx', protect, authorize('Supervisor', 'Admin'), (req, res) => {
  try {
    const empRows = db.prepare(
      `SELECT u.employee_code, u.name, d.name AS department, u.designation, s.name AS reporting_manager,
              COUNT(wl.id) AS total_logs,
              SUM(CASE WHEN wl.status = 'Approved' THEN 1 ELSE 0 END) AS approved_logs,
              ROUND(COALESCE(SUM(wl.final_score), 0), 2) AS final_score
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id
       LEFT JOIN users s ON u.supervisor_id = s.id
       LEFT JOIN work_logs wl ON u.id = wl.employee_id
       WHERE u.role = 'Employee'
       GROUP BY u.id
       ORDER BY final_score DESC`
    ).all();

    const leaderboardSheet = [
      ['Employee ID', 'Name', 'Department', 'Designation', 'Reporting Manager', 'Total Logs', 'Approved Logs', 'Final Score', 'Appraisal Grade'],
      ...empRows.map(r => {
        const g = calculateGrade(r.final_score);
        return [r.employee_code, r.name, r.department || 'Unassigned', r.designation, r.reporting_manager || 'Department Head', r.total_logs, r.approved_logs, r.final_score, `${g.grade} (${g.label})`];
      })
    ];

    const deptRows = db.prepare(
      `SELECT d.code, d.name, d.head_name,
              COUNT(DISTINCT u.id) AS officers,
              COUNT(wl.id) AS submissions,
              ROUND(COALESCE(AVG(CASE WHEN wl.status = 'Approved' THEN wl.approved_score END), 0), 1) AS avg_pct
       FROM departments d
       LEFT JOIN users u ON d.id = u.department_id AND u.role = 'Employee'
       LEFT JOIN work_logs wl ON u.id = wl.employee_id
       GROUP BY d.id`
    ).all();

    const deptSheet = [
      ['Dept Code', 'Department Name', 'Department Head', 'Assigned Officers', 'Total Submissions', 'Avg KPI Achievement %'],
      ...deptRows.map(d => [d.code, d.name, d.head_name, d.officers, d.submissions, d.avg_pct])
    ];

    const logRows = db.prepare(
      `SELECT wl.id, u.employee_code, u.name, k.kpi_code, k.title, wl.achieved_value, k.target_value, k.weightage, wl.status, wl.final_score, wl.supervisor_remarks
       FROM work_logs wl
       JOIN users u ON wl.employee_id = u.id
       JOIN kpis k ON wl.kpi_id = k.id
       ORDER BY wl.id DESC`
    ).all();

    const logsSheet = [
      ['Log ID', 'Officer ID', 'Officer Name', 'KPI Code', 'KPI Title', 'Achieved', 'Target', 'Weightage %', 'Status', 'Weighted Score', 'Remarks'],
      ...logRows.map(l => [l.id, l.employee_code, l.name, l.kpi_code, l.title, l.achieved_value, l.target_value, l.weightage, l.status, l.final_score, l.supervisor_remarks || ''])
    ];

    const buffer = xlsx.build([
      { name: 'Appraisal Leaderboard', data: leaderboardSheet },
      { name: 'Department Analytics', data: deptSheet },
      { name: 'Work Submissions', data: logsSheet }
    ]);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="workforce-performance-report.xlsx"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
