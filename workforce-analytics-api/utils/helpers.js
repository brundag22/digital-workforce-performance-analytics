const db = require('../db');

function logAudit(user, action, details = '') {
  try {
    db.prepare(
      'INSERT INTO audit_logs (user_id, user_name, role, action, details) VALUES (?, ?, ?, ?, ?)'
    ).run(user?.id || null, user?.name || 'System', user?.role || 'System', action, details);
  } catch (err) {
    console.error('[AUDIT ERROR]', err.message);
  }
}

function calculateGrade(score) {
  const s = Number(score) || 0;
  if (s >= 90) return { grade: 'A+', label: 'Outstanding' };
  if (s >= 80) return { grade: 'A', label: 'Exceeds Expectations' };
  if (s >= 70) return { grade: 'B', label: 'Meets Expectations' };
  if (s >= 60) return { grade: 'C', label: 'Needs Improvement' };
  return { grade: 'D', label: 'Unsatisfactory' };
}

module.exports = { logAudit, calculateGrade };
