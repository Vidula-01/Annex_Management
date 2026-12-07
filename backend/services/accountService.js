const { hashPassword, generateTempPassword } = require('../utils/password');
const { AppError } = require('../utils/response');

/**
 * Creates a user row with a random temporary password (must_change_password = 1).
 * Returns { id, temporaryPassword }. The plaintext exists only in memory and the HTTP response.
 */
async function createUser(conn, { username, email, role, createdBy }) {
  const [dup] = await conn.query('SELECT username, email FROM users WHERE username = ? OR email = ?', [username, email]);
  if (dup.length) {
    const errors = [];
    if (dup.some((d) => d.username.toLowerCase() === username.toLowerCase())) errors.push('username is already taken');
    if (dup.some((d) => d.email.toLowerCase() === email.toLowerCase())) errors.push('email is already registered');
    throw new AppError(409, 'Account already exists', errors);
  }
  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const [ins] = await conn.query(
    `INSERT INTO users (username, email, password_hash, role, status, must_change_password, created_by)
     VALUES (?, ?, ?, ?, 'active', 1, ?)`, [username, email, passwordHash, role, createdBy || null]);
  return { id: ins.insertId, temporaryPassword };
}

/** Sets a new temporary password, forces change on next login and revokes existing sessions. */
async function resetToTemporaryPassword(conn, userId) {
  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await conn.query(
    'UPDATE users SET password_hash = ?, must_change_password = 1, token_version = token_version + 1 WHERE id = ?',
    [passwordHash, userId]);
  return temporaryPassword;
}

module.exports = { createUser, resetToTemporaryPassword };
