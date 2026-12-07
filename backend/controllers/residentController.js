const { pool, withTransaction } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { createUser, resetToTemporaryPassword } = require('../services/accountService');
const { assignBed } = require('../services/allocationService');
const { localDate } = require('../utils/dates');

const BASE = `
  SELECT r.id, r.user_id, r.full_name, r.phone, r.address, r.emergency_contact, r.emergency_phone, r.created_at,
         u.username, u.email, u.status, u.must_change_password, u.last_login_at,
         a.id AS allocation_id, a.start_date, b.id AS bed_id, b.bed_number,
         rm.id AS room_id, rm.room_number, rm.monthly_rent
    FROM residents r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN allocations a ON a.resident_id = r.id AND a.status = 'active'
    LEFT JOIN beds b ON b.id = a.bed_id
    LEFT JOIN rooms rm ON rm.id = b.room_id`;
// password_hash is never selected anywhere in this file.

const getResident = async (id, conn = pool) => (await conn.query(`${BASE} WHERE r.id = ?`, [id]))[0][0];

const profileRules = {
  full_name: { required: true, max: 120 },
  phone: { required: true, type: 'phone' },
  address: { max: 255 },
  emergency_contact: { max: 120 },
  emergency_phone: { type: 'phone' }
};

exports.list = asyncHandler(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const where = []; const params = [];
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 150);
    if (/^#\d+$/.test(term)) {
      where.push('r.id = ?'); params.push(Number(term.slice(1)));
    } else {
      const like = '%' + term.replace(/[!%_]/g, '!$&') + '%';
      where.push("(r.full_name LIKE ? ESCAPE '!' OR u.username LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!' OR r.phone LIKE ? ESCAPE '!')");
      params.push(like, like, like, like);
    }
  }
  if (['active', 'inactive'].includes(req.query.status)) { where.push('u.status = ?'); params.push(req.query.status); }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM residents r JOIN users u ON u.id = r.user_id${clause}`, params);
  const [rows] = await pool.query(`${BASE}${clause} ORDER BY r.id DESC LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  ok(res, { residents: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

exports.get = asyncHandler(async (req, res) => {
  const r = await getResident(req.params.id);
  if (!r) throw new AppError(404, 'Resident not found');
  ok(res, { resident: r });
});

exports.create = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    ...profileRules,
    username: { required: true, type: 'username' },
    email: { required: true, type: 'email' },
    bed_id: { type: 'int', min: 1 },
    start_date: { type: 'date' }
  });
  const startDate = d.start_date || localDate();

  const { residentId, temporaryPassword } = await withTransaction(async (conn) => {
    const user = await createUser(conn, { username: d.username, email: d.email, role: 'resident', createdBy: req.user.id });
    const [ins] = await conn.query(
      'INSERT INTO residents (user_id, full_name, phone, address, emergency_contact, emergency_phone) VALUES (?, ?, ?, ?, ?, ?)',
      [user.id, d.full_name, d.phone, d.address || null, d.emergency_contact || null, d.emergency_phone || null]);
    if (d.bed_id) await assignBed(conn, { residentId: ins.insertId, bedId: d.bed_id, startDate });
    return { residentId: ins.insertId, temporaryPassword: user.temporaryPassword };
  });

  // The temporary password is shown ONCE to the admin and is not stored or logged in plaintext.
  ok(res, { resident: await getResident(residentId), temporaryPassword, mustChangePassword: true },
    'Resident account created. Share the temporary password securely; it will not be shown again.', 201);
});

exports.update = asyncHandler(async (req, res) => {
  const d = validate(req.body, { ...profileRules, email: { type: 'email' } });
  await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT user_id FROM residents WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!rows[0]) throw new AppError(404, 'Resident not found');
    await conn.query(
      'UPDATE residents SET full_name = ?, phone = ?, address = ?, emergency_contact = ?, emergency_phone = ? WHERE id = ?',
      [d.full_name, d.phone, d.address || null, d.emergency_contact || null, d.emergency_phone || null, req.params.id]);
    if (d.email) await conn.query('UPDATE users SET email = ? WHERE id = ?', [d.email, rows[0].user_id]);
  });
  ok(res, { resident: await getResident(req.params.id) }, 'Resident updated');
});

exports.setStatus = asyncHandler(async (req, res) => {
  const { status } = validate(req.body, { status: { required: true, type: 'enum', values: ['active', 'inactive'] } });
  const r = await getResident(req.params.id);
  if (!r) throw new AppError(404, 'Resident not found');
  // Bumping token_version also kills any session the resident currently has.
  await pool.query('UPDATE users SET status = ?, token_version = token_version + 1 WHERE id = ?', [status, r.user_id]);
  ok(res, { resident: await getResident(req.params.id) }, `Resident account ${status === 'active' ? 'activated' : 'deactivated'}`);
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const r = await getResident(req.params.id);
  if (!r) throw new AppError(404, 'Resident not found');
  const temporaryPassword = await withTransaction((conn) => resetToTemporaryPassword(conn, r.user_id));
  ok(res, { temporaryPassword, mustChangePassword: true },
    'Temporary password generated. Share it securely; it will not be shown again.');
});

/** Resident self-service: scoped strictly to req.user.id, never to an id from the request. */
exports.myProfile = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(`${BASE} WHERE r.user_id = ?`, [req.user.id]);
  if (!rows[0]) throw new AppError(404, 'Resident profile not found');
  const { user_id, last_login_at, must_change_password, ...safe } = rows[0];
  ok(res, { profile: safe });
});

