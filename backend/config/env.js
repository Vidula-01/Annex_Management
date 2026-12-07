const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const e = process.env;
const int = (v, d) => { const n = parseInt(v, 10); return Number.isInteger(n) && n >= 0 ? n : d; };

const config = {
  nodeEnv: e.NODE_ENV || 'development',
  port: parseInt(e.PORT, 10) || 3000,
  db: {
    host: e.DB_HOST || '127.0.0.1',
    port: parseInt(e.DB_PORT, 10) || 3306,
    user: e.DB_USER,
    password: e.DB_PASSWORD,
    database: e.DB_NAME || 'annexmanagement'
  },
  jwt: { secret: e.JWT_SECRET, expiresIn: e.JWT_EXPIRES_IN || '8h' },
  bcryptRounds: parseInt(e.BCRYPT_ROUNDS, 10) || 12,
  smtp: {
    host: e.SMTP_HOST, port: parseInt(e.SMTP_PORT, 10) || 587,
    secure: e.SMTP_SECURE === 'true', user: e.SMTP_USER, pass: e.SMTP_PASS,
    from: e.EMAIL_FROM
  },
  frontendUrl: e.FRONTEND_URL || 'http://localhost:3000',
  // Number of reverse-proxy hops (or an Express 'trust proxy' value). Needed so rate limits see real client IPs.
  trustProxy: e.TRUST_PROXY ? (/^\d+$/.test(e.TRUST_PROXY) ? parseInt(e.TRUST_PROXY, 10) : e.TRUST_PROXY) : false,
  // Monthly rent invoices. The scheduler only runs when RENT_AUTOMATION=true; the admin button always works.
  rent: {
    automation: e.RENT_AUTOMATION === 'true',
    dueDay: Math.min(Math.max(int(e.RENT_DUE_DAY, 1), 1), 28),
    graceDays: int(e.RENT_GRACE_DAYS, 5),
    reminderDaysBefore: int(e.RENT_REMINDER_DAYS_BEFORE, 3),
    runHour: Math.min(int(e.RENT_RUN_HOUR, 8), 23)
  },
  allowAdminCreation: e.ALLOW_ADMIN_CREATION !== 'false',
  frontendDir: path.join(__dirname, '..', '..', 'my-react-app','dist')
};

config.assertValid = () => {
  const problems = [];
  if (!config.jwt.secret || config.jwt.secret.length < 32) problems.push('JWT_SECRET must be set and at least 32 characters');
  if (!config.db.user) problems.push('DB_USER must be set');
  if (problems.length) throw new Error('Invalid configuration: ' + problems.join('; '));
};

module.exports = config;
