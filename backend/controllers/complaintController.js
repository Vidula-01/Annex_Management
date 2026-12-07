const { pool } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { residentIdForUser, enumRule, pageParams, pageMeta } = require('../utils/helpers');
const notify = require('../services/notificationService');

const STATUSES = ['pending', 'in_progress', 'resolved', 'closed'];

// Residents create and see their own complaints; admin manages all and responds.
exports.listComplaints = asyncHandler(async (req, res) => {
  const admin = req.user.role === 'admin';
  const rid = admin ? null : await residentIdForUser(req.user.id);
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const where = [], args = [];
  if (rid) { where.push('c.resident_id = ?'); args.push(rid); }
  if (status) { where.push('c.status = ?'); args.push(status); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const p = pageParams(req.query, { limit: 50, max: 200 });
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM complaints c ${clause}`, args);
  const [rows] = await pool.query(
    `SELECT c.*, r.full_name FROM complaints c JOIN residents r ON r.id = c.resident_id ${clause}
      ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`, [...args, p.limit, p.offset]);
  ok(res, { complaints: rows, pagination: pageMeta(p, total) });
});

exports.createComplaint = asyncHandler(async (req, res) => {
  const d = validate(req.body, { subject: { required: true, max: 150 }, description: { required: true, max: 5000, min: 5 } });
  const rid = await residentIdForUser(req.user.id);
  const [x] = await pool.query('INSERT INTO complaints (resident_id, subject, description) VALUES (?,?,?)', [rid, d.subject, d.description]);
  ok(res, { complaint_id: x.insertId }, 'Complaint submitted', 201);
});

exports.updateComplaint = asyncHandler(async (req, res) => {
  const d = validate(req.body, { status: enumRule(STATUSES, false), admin_response: { max: 5000 } });
  if (d.status === undefined && d.admin_response === undefined) throw new AppError(400, 'Nothing to update');
  const [[before]] = await pool.query('SELECT * FROM complaints WHERE id = ?', [req.params.id]);
  if (!before) throw new AppError(404, 'Complaint not found');
  await pool.query('UPDATE complaints SET status = COALESCE(?, status), admin_response = COALESCE(?, admin_response) WHERE id = ?',
    [d.status ?? null, d.admin_response ?? null, before.id]);
  const [[after]] = await pool.query('SELECT * FROM complaints WHERE id = ?', [before.id]);
  // Tell the resident only when something they can see actually changed.
  if (after.status !== before.status || (after.admin_response || '') !== (before.admin_response || '')) notify.complaintUpdated(after.resident_id, after);
  ok(res, {}, 'Complaint updated');
});
