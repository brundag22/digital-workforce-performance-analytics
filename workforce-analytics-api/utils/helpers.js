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

function notifyUser(userId, title, message, type = 'info', link = '/dashboard.html') {
  try {
    if (!userId) return;
    db.prepare(
      'INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, title, message, type, link);
  } catch (err) {
    console.error('[NOTIFY ERROR]', err.message);
  }
}

function notifyRoles(roles, title, message, type = 'info', link = '/dashboard.html') {
  try {
    const placeholders = roles.map(() => '?').join(',');
    const users = db.prepare(`SELECT id FROM users WHERE role IN (${placeholders})`).all(...roles);
    const stmt = db.prepare('INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, ?, ?)');
    for (const u of users) stmt.run(u.id, title, message, type, link);
  } catch (err) {
    console.error('[NOTIFY ROLES ERROR]', err.message);
  }
}

function calculateGrade(score) {
  const s = Number(score) || 0;
  if (s >= 90) return { grade: 'A+', label: 'Outstanding' };
  if (s >= 80) return { grade: 'A', label: 'Exceeds Expectations' };
  if (s >= 70) return { grade: 'B', label: 'Meets Expectations' };
  if (s >= 60) return { grade: 'C', label: 'Needs Improvement' };
  return { grade: 'D', label: 'Developing / Action Needed' };
}

module.exports = { logAudit, notifyUser, notifyRoles, calculateGrade };
