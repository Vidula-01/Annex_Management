const { pool } = require('../config/db');
const { ok, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { pageParams, pageMeta } = require('../utils/helpers');

// Public contact form: the route adds a rate limit; a filled-in hidden "website" field marks a bot.
exports.contact = asyncHandler(async (req, res) => {
  if (typeof req.body?.website === 'string' && req.body.website.trim()) return ok(res, {}, 'Your message has been sent', 201);
  const d = validate(req.body, { name: { required: true, max: 120 }, email: { required: true, type: 'email' }, message: { required: true, min: 5, max: 5000 } });
  await pool.query('INSERT INTO contact_messages (name, email, message) VALUES (?,?,?)', [d.name, d.email, d.message]);
  ok(res, {}, 'Your message has been sent', 201);
});

exports.listContacts = asyncHandler(async (req, res) => {
  const p = pageParams(req.query, { limit: 50, max: 200 });
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM contact_messages');
  const [messages] = await pool.query('SELECT id, name, email, message, created_at FROM contact_messages ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?', [p.limit, p.offset]);
  ok(res, { messages, pagination: pageMeta(p, total) });
});
