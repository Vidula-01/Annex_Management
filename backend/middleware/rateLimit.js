const rateLimit = require('express-rate-limit');

const make = (windowMs, limit, message) => rateLimit({
  windowMs, limit, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, message, errors: [] })
});
const loginLimiter = (limit = 10) => make(15 * 60 * 1000, limit, 'Too many login attempts. Try again later.');
const recoveryLimiter = (limit = 5) => make(60 * 60 * 1000, limit, 'Too many password recovery attempts. Try again later.');
const contactLimiter = (limit = 5) => make(60 * 60 * 1000, limit, 'Too many messages sent. Please try again later.');

module.exports = { loginLimiter, recoveryLimiter, contactLimiter };
