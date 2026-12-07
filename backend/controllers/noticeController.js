const { pool } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { enumRule, pageParams, pageMeta } = require('../utils/helpers');
const notify = require('../services/notificationService');

const STATUSES = ['draft', 'published', 'archived'];

// /notices is public and only exposes published notices; /admin/notices (admin only) also lists drafts.
exports.listNotices = asyncHandler(async (req, res) => {
  const admin = req.user?.role === 'admin';
  const clause = admin ? '' : "WHERE status = 'published' AND published_at <= NOW()";
  const p = pageParams(req.query, { limit: 50, max: 200 });
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM notices ${clause}`);
  const [rows] = await pool.query(
    `SELECT id, title, content, published_at, status, created_at FROM notices ${clause}
      ORDER BY COALESCE(published_at, created_at) DESC, id DESC LIMIT ? OFFSET ?`, [p.limit, p.offset]);
  ok(res, { notices: rows, pagination: pageMeta(p, total) });
});

exports.createNotice = asyncHandler(async (req, res) => {
  const d = validate(req.body, { title: { required: true, max: 150 }, content: { required: true, max: 10000 }, status: enumRule(STATUSES, false) });
  const status = d.status || 'draft';
  const [x] = await pool.query('INSERT INTO notices (title, content, status, published_at) VALUES (?,?,?,?)',
    [d.title, d.content, status, status === 'published' ? new Date() : null]);
  if (status === 'published') notify.noticePublished({ title: d.title, content: d.content });
  ok(res, { notice_id: x.insertId }, 'Notice created', 201);
});

exports.updateNotice = asyncHandler(async (req, res) => {
  const d = validate(req.body, { title: { max: 150 }, content: { max: 10000 }, status: enumRule(STATUSES, false) });
  const [[before]] = await pool.query('SELECT * FROM notices WHERE id = ?', [req.params.id]);
  if (!before) throw new AppError(404, 'Notice not found');
  await pool.query(
    "UPDATE notices SET title=COALESCE(?,title), content=COALESCE(?,content), status=COALESCE(?,status), published_at=IF(?='published', COALESCE(published_at, NOW()), published_at) WHERE id=?",
    [d.title ?? null, d.content ?? null, d.status ?? null, d.status || '', before.id]);
  // Email residents only the first time a notice goes live, never on later edits or re-publishing.
  if (d.status === 'published' && !before.published_at) notify.noticePublished({ title: d.title || before.title, content: d.content || before.content });
  ok(res, {}, 'Notice updated');
});

exports.deleteNotice = asyncHandler(async (req, res) => {
  const [x] = await pool.query('DELETE FROM notices WHERE id = ?', [req.params.id]);
  if (!x.affectedRows) throw new AppError(404, 'Notice not found');
  ok(res, {}, 'Notice deleted');
});
