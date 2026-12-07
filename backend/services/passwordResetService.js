const crypto = require('crypto');
const config = require('../config/env');
const { pool, withTransaction } = require('../config/db');
const { hashPassword, validatePasswordStrength } = require('../utils/password');
const { sendMail } = require('./mailer');
const { AppError } = require('../utils/response');

const OTP_TTL_MIN = 10;
const RESET_TOKEN_TTL_MIN = 15;
const MAX_ATTEMPTS = 5;

// OTPs have only ~20 bits of entropy, so they are hashed with a keyed HMAC (secret = JWT_SECRET) and
// guarded by an attempt counter. Reset tokens are 256-bit random values, stored as SHA-256.
const hmac = (userId, otp) => crypto.createHmac('sha256', config.jwt.secret).update(`${userId}:${otp}`).digest('hex');
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const GENERIC_BAD = 'Invalid or expired code';

async function findActiveUser(identifier) {
  const [rows] = await pool.query(
    "SELECT id, username, email FROM users WHERE (username = ? OR email = ?) AND status = 'active' LIMIT 1",
    [identifier, identifier]);
  return rows[0];
}

/** Always resolves without revealing whether the account exists. */
async function requestOtp(identifier) {
  const user = await findActiveUser(identifier);
  if (!user) return;
  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await withTransaction(async (conn) => {
    await conn.query('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [user.id]);
    await conn.query(
      'INSERT INTO password_resets (user_id, otp_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))',
      [user.id, hmac(user.id, otp), OTP_TTL_MIN]);
  });
  const sent = await sendMail({
    to: user.email,
    subject: 'Your password reset code',
    text: `Your password reset code is ${otp}. It expires in ${OTP_TTL_MIN} minutes. If you did not request this, ignore this email.`
  });
  if (!sent) {
    // Do not leave a valid OTP in the database when delivery failed.
    await pool.query(
      'UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL',
      [user.id]
    );
    throw new AppError(503, 'We could not send the verification email. Please check the email settings or contact the administrator.');
  }
}

/** Verifies the OTP; on success returns a single-use reset token. */
async function verifyOtp(identifier, otp) {
  const user = await findActiveUser(identifier);
  if (!user || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) throw new AppError(400, GENERIC_BAD);
  return withTransaction(async (conn) => {
    const [rows] = await conn.query(
      `SELECT * FROM password_resets WHERE user_id = ? AND used_at IS NULL AND verified_at IS NULL
         AND expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1 FOR UPDATE`, [user.id]);
    const row = rows[0];
    if (!row || row.attempts >= MAX_ATTEMPTS) throw new AppError(400, GENERIC_BAD);
    if (!safeEqual(row.otp_hash, hmac(user.id, otp))) {
      await conn.query('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?', [row.id]);
      await conn.commit(); // persist the attempt counter even though we are about to fail
      throw new AppError(400, GENERIC_BAD);
    }
    const token = crypto.randomBytes(32).toString('hex');
    await conn.query(
      `UPDATE password_resets SET verified_at = UTC_TIMESTAMP(), reset_token_hash = ?,
         expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id = ?`,
      [sha256(token), RESET_TOKEN_TTL_MIN, row.id]);
    return token;
  });
}

async function resetPassword(resetToken, newPassword) {
  if (typeof resetToken !== 'string' || !/^[0-9a-f]{64}$/.test(resetToken)) throw new AppError(400, GENERIC_BAD);
  await withTransaction(async (conn) => {
    const [rows] = await conn.query(
      `SELECT pr.id, pr.user_id, u.username FROM password_resets pr JOIN users u ON u.id = pr.user_id
        WHERE pr.reset_token_hash = ? AND pr.used_at IS NULL AND pr.verified_at IS NOT NULL
          AND pr.expires_at > UTC_TIMESTAMP() AND u.status = 'active' FOR UPDATE`, [sha256(resetToken)]);
    const row = rows[0];
    if (!row) throw new AppError(400, GENERIC_BAD);
    const problems = validatePasswordStrength(newPassword, row.username);
    if (problems.length) throw new AppError(400, 'Validation failed', problems);
    const hash = await hashPassword(newPassword);
    await conn.query(
      'UPDATE users SET password_hash = ?, must_change_password = 0, token_version = token_version + 1 WHERE id = ?', [hash, row.user_id]);
    await conn.query('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL', [row.user_id]);
  });
}

module.exports = { requestOtp, verifyOtp, resetPassword };
