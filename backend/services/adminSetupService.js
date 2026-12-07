const { pool } = require('../config/db');
const { hashPassword, validatePasswordStrength } = require('../utils/password');
const { validate } = require('../validators');
const { AppError } = require('../utils/response');

/**
 * One-time initial admin creation. Refuses to run once ANY admin exists, so leaving the
 * script on the server is harmless. Password is supplied by the operator (never hardcoded).
 */
async function createInitialAdmin({ username, email, password }) {
  const clean = validate({ username, email }, { username: { required: true, type: 'username' }, email: { required: true, type: 'email' } });
  const problems = validatePasswordStrength(password, clean.username);
  if (problems.length) throw new AppError(400, 'Validation failed', problems);

  const conn = await pool.getConnection();
  try {
    await conn.query("SELECT GET_LOCK('annex_initial_admin', 10)");
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'");
    if (n > 0) throw new AppError(409, 'Setup already completed: an admin account exists. Use the admin dashboard to create more admins.');
    const hash = await hashPassword(password);
    const [ins] = await conn.query(
      "INSERT INTO users (username, email, password_hash, role, status, must_change_password) VALUES (?, ?, ?, 'admin', 'active', 0)",
      [clean.username, clean.email, hash]);
    return ins.insertId;
  } finally {
    try { await conn.query("SELECT RELEASE_LOCK('annex_initial_admin')"); } catch (_) { /* ignore */ }
    conn.release();
  }
}

module.exports = { createInitialAdmin };
