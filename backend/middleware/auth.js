const { pool } = require('../config/db');
const { verifyToken, COOKIE_NAME } = require('../utils/token');
const { AppError } = require('../utils/response');

function extractToken(req) {
  const h = req.headers.authorization;
  if (h && h.startsWith('Bearer ')) return h.slice(7);
  return (req.cookies && req.cookies[COOKIE_NAME]) || null;
}

/** Verifies the JWT AND re-checks the account in the database on every request. Returns user row or null. */
async function loadUser(req) {
  const token = extractToken(req);
  if (!token) return null;
  let payload;
  try { payload = verifyToken(token); } catch (_) { return null; }
  const [rows] = await pool.query(
    'SELECT id, username, email, role, status, must_change_password, token_version FROM users WHERE id = ?',
    [payload.sub]
  );
  const user = rows[0];
  if (!user || user.status !== 'active' || user.token_version !== payload.tv) return null;
  return user;
}

/**
 * authenticate(): requires a valid session; blocks everything while must_change_password is set.
 * authenticate({ allowPasswordChange: true }): used only by /me, /logout, /change-password.
 */
const authenticate = (opts = {}) => async (req, res, next) => {
  try {
    const user = await loadUser(req);
    if (!user) throw new AppError(401, 'Authentication required');
    if (user.must_change_password && !opts.allowPasswordChange) {
      throw new AppError(403, 'You must change your password before continuing', [], 'PASSWORD_CHANGE_REQUIRED');
    }
    req.user = user;
    next();
  } catch (err) { next(err); }
};

/** Role always comes from the database row loaded above, never from the request. */
const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new AppError(403, 'You do not have permission to perform this action'));
  next();
};

/** Gate for HTML dashboard pages (browser navigation): redirect instead of JSON. */
const requirePage = (role) => async (req, res, next) => {
  try {
    const user = await loadUser(req);
    if (!user || user.role !== role) return res.redirect('/login');
    if (user.must_change_password) return res.redirect('/change-password');
    next();
  } catch (err) { next(err); }
};

module.exports = { authenticate, authorize, requirePage, loadUser };
