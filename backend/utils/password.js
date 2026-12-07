const bcrypt = require('bcrypt');
const crypto = require('crypto');
const config = require('../config/env');

const hashPassword = (plain) => bcrypt.hash(plain, config.bcryptRounds);
const comparePassword = (plain, hash) => bcrypt.compare(plain, hash);

/** Returns a list of problems (empty array = acceptable). */
function validatePasswordStrength(pw, username = '') {
  const errors = [];
  if (typeof pw !== 'string') return ['Password is required'];
  if (pw.length < 10) errors.push('Password must be at least 10 characters');
  if (pw.length > 72) errors.push('Password must be at most 72 characters');
  if (!/[a-z]/.test(pw)) errors.push('Password must contain a lowercase letter');
  if (!/[A-Z]/.test(pw)) errors.push('Password must contain an uppercase letter');
  if (!/[0-9]/.test(pw)) errors.push('Password must contain a digit');
  if (username && pw.toLowerCase().includes(String(username).toLowerCase())) errors.push('Password must not contain the username');
  return errors;
}

/** Cryptographically secure temporary password; ambiguous characters removed; always meets the policy. */
function generateTempPassword(length = 14) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%&*?'];
  const all = sets.join('');
  const pick = (s) => s[crypto.randomInt(s.length)];
  const chars = sets.map(pick);
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

module.exports = { hashPassword, comparePassword, validatePasswordStrength, generateTempPassword };
