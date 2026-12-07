const { pool } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { comparePassword, hashPassword, validatePasswordStrength } = require('../utils/password');
const { signToken, COOKIE_NAME, cookieOptions } = require('../utils/token');
const { loadUser } = require('../middleware/auth');
const reset = require('../services/passwordResetService');

let dummyHash;
const getDummyHash = async () => dummyHash || (dummyHash = await hashPassword('timing-equaliser-Pw1'));

const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email, role: u.role, mustChangePassword: !!u.must_change_password });
const homeFor = (u) => (u.must_change_password ? '/change-password' : u.role === 'admin' ? '/admin/dashboard' : '/resident/dashboard');

exports.login = asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password || password.length > 200) {
    throw new AppError(400, 'Username and password are required');
  }
  const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username.trim()]);
  const user = rows[0];
  // Always run bcrypt so response time does not reveal whether the username exists.
  const match = await comparePassword(password, user ? user.password_hash : await getDummyHash());
  if (!user || !match) throw new AppError(401, 'Invalid username or password');
  if (user.status !== 'active') throw new AppError(403, 'This account is inactive. Please contact the administrator.');

  await pool.query('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  ok(res, { token, user: publicUser(user), redirect: homeFor(user) }, 'Login successful');
});

exports.logout = asyncHandler(async (req, res) => {
  const user = await loadUser(req);
  if (user) await pool.query('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [user.id]); // revokes this and other sessions
  res.clearCookie(COOKIE_NAME, cookieOptions());
  ok(res, {}, 'Logged out');
});

exports.me = (req, res) => ok(res, { user: publicUser(req.user) });

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') throw new AppError(400, 'Current and new password are required');
  const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  const user = rows[0];
  if (!(await comparePassword(currentPassword, user.password_hash))) throw new AppError(400, 'Current password is incorrect');
  const problems = validatePasswordStrength(newPassword, user.username);
  if (newPassword === currentPassword) problems.push('New password must be different from the current password');
  if (problems.length) throw new AppError(400, 'Validation failed', problems);

  const hash = await hashPassword(newPassword);
  await pool.query('UPDATE users SET password_hash = ?, must_change_password = 0, token_version = token_version + 1 WHERE id = ?', [hash, user.id]);
  const fresh = { ...user, must_change_password: 0, token_version: user.token_version + 1 };
  res.cookie(COOKIE_NAME, signToken(fresh), cookieOptions());
  ok(res, { token: signToken(fresh), redirect: homeFor(fresh) }, 'Password changed');
});

const identifierOf = (body) => {
  const v = body && body.identifier;
  if (typeof v !== 'string' || !v.trim() || v.length > 255) throw new AppError(400, 'Username or email is required');
  return v.trim();
};

exports.forgotPassword = asyncHandler(async (req, res) => {
  await reset.requestOtp(identifierOf(req.body));
  ok(res, {}, 'If an account matches, a verification code has been sent to its registered email.');
});

exports.verifyOtp = asyncHandler(async (req, res) => {
  const resetToken = await reset.verifyOtp(identifierOf(req.body), req.body.otp);
  ok(res, { resetToken }, 'Code verified');
});

exports.resetPassword = asyncHandler(async (req, res) => {
  await reset.resetPassword(req.body && req.body.resetToken, req.body && req.body.newPassword);
  ok(res, {}, 'Password has been reset. You can now log in.');
});
