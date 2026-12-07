const { pool } = require('../config/db');
const { AppError } = require('./response');

/** Resident profile id for a logged-in user; 404 when the account has no resident profile. */
async function residentIdForUser(userId, conn = pool) {
  const [[row]] = await conn.query('SELECT id FROM residents WHERE user_id = ?', [userId]);
  if (!row) throw new AppError(404, 'Resident profile not found');
  return row.id;
}

/** Validator rule for an enum field. */
const enumRule = (values, required = true) => ({ required, type: 'enum', values });

/** ?page=&limit= -> { page, limit, offset }. */
function pageParams(query, { limit: dflt = 25, max = 100 } = {}) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || dflt, 1), max);
  return { page, limit, offset: (page - 1) * limit };
}
const pageMeta = (p, total) => ({ page: p.page, limit: p.limit, total, pages: Math.ceil(total / p.limit) });

const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);

module.exports = { residentIdForUser, enumRule, pageParams, pageMeta, isoDate };
