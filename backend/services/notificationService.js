const { pool } = require('../config/db');
const config = require('../config/env');
const { sendMail } = require('./mailer');

/**
 * Best-effort email notifications (complaint replies, room-change decisions, new notices).
 * They never block or fail the request that triggered them: work is started in the background and
 * tracked so tests (and a clean shutdown) can wait for it with flush().
 */
const pending = new Set();
function background(task) {
  const p = Promise.resolve().then(task).catch((err) => console.error('[notify] failed:', err.code || err.message));
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}
const flush = () => Promise.allSettled([...pending]);
const enabled = () => config.nodeEnv === 'test' || Boolean(config.smtp.host); // email not configured: skip quietly

async function annexName() {
  const [[s]] = await pool.query('SELECT annex_name FROM website_settings WHERE id = 1');
  return (s && s.annex_name) || 'Annex management';
}
const clip = (s, n = 600) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

async function mailResident(residentId, subject, bodyLines) {
  const [[r]] = await pool.query(
    "SELECT r.full_name, u.email FROM residents r JOIN users u ON u.id = r.user_id WHERE r.id = ? AND u.status = 'active'", [residentId]);
  if (!r) return false;
  const text = `Hello ${r.full_name},\n\n${bodyLines.join('\n')}\n\n${await annexName()}\n`;
  return sendMail({ to: r.email, subject, text });
}

const complaintUpdated = (residentId, complaint) => enabled() && background(() => {
  const lines = [`Management has updated your complaint "${complaint.subject}".`, `Status: ${String(complaint.status).replace('_', ' ')}`];
  if (complaint.admin_response) lines.push('', 'Response from management:', clip(complaint.admin_response));
  return mailResident(residentId, `Update on your complaint: ${complaint.subject}`, lines);
});

const roomChangeDecided = (residentId, status, roomNumber, response) => enabled() && background(() => {
  const lines = [`Your room change request for Room ${roomNumber} has been ${status}.`];
  if (response) lines.push('', 'Message from management:', clip(response));
  return mailResident(residentId, `Room change request ${status}`, lines);
});

const noticePublished = (notice) => enabled() && background(async () => {
  const [rows] = await pool.query(
    "SELECT u.email, r.full_name FROM residents r JOIN users u ON u.id = r.user_id WHERE u.status = 'active'");
  const name = await annexName();
  for (const r of rows) { // one message each, so addresses are never shared between residents
    await sendMail({ to: r.email, subject: `Notice: ${notice.title}`, text: `Hello ${r.full_name},\n\n${notice.title}\n\n${clip(notice.content, 1500)}\n\n${name}\n` });
  }
});

module.exports = { complaintUpdated, roomChangeDecided, noticePublished, flush };
