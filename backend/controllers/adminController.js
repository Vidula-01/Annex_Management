const { pool, withTransaction } = require('../config/db');
const config = require('../config/env');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { createUser } = require('../services/accountService');

exports.create = asyncHandler(async (req, res) => {
  if (!config.allowAdminCreation) throw new AppError(403, 'Creating additional admin accounts is disabled (ALLOW_ADMIN_CREATION=false)');
  const d = validate(req.body, { username: { required: true, type: 'username' }, email: { required: true, type: 'email' } });
  const user = await withTransaction((conn) => createUser(conn, { ...d, role: 'admin', createdBy: req.user.id }));
  ok(res, { admin: { id: user.id, username: d.username, email: d.email }, temporaryPassword: user.temporaryPassword, mustChangePassword: true },
    'Admin account created. Share the temporary password securely; it will not be shown again.', 201);
});

exports.list = asyncHandler(async (req, res) => {
  const [rows] = await pool.query("SELECT id, username, email, status, last_login_at, created_at FROM users WHERE role = 'admin' ORDER BY id");
  ok(res, { admins: rows });
});

exports.setStatus = asyncHandler(async (req, res) => {
  const { status } = validate(req.body, { status: { required: true, type: 'enum', values: ['active', 'inactive'] } });
  if (Number(req.params.id) === req.user.id) throw new AppError(400, 'You cannot change your own account status');
  const [r] = await pool.query("UPDATE users SET status = ?, token_version = token_version + 1 WHERE id = ? AND role = 'admin'", [status, req.params.id]);
  if (!r.affectedRows) throw new AppError(404, 'Admin not found');
  ok(res, {}, `Admin account ${status === 'active' ? 'activated' : 'deactivated'}`);
});
