const nodemailer = require('nodemailer');
const config = require('../config/env');

let transport;
const testOutbox = []; // only populated when NODE_ENV === 'test'

function getTransport() {
  if (transport) return transport;
  if (config.nodeEnv === 'test') transport = nodemailer.createTransport({ jsonTransport: true });
  else if (config.smtp.host) {
    transport = nodemailer.createTransport({
      host: config.smtp.host, port: config.smtp.port, secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined
    });
  }
  return transport;
}

/** Returns true if handed to the transport. Never logs message bodies (they contain OTPs). */
async function sendMail({ to, subject, text }) {
  const t = getTransport();
  if (!t) { console.error('[mailer] SMTP is not configured; email not sent. Set SMTP_HOST, SMTP_USER, SMTP_PASS and EMAIL_FROM in the project-root .env file.'); return false; }
  try {
    await t.sendMail({ from: config.smtp.from || 'no-reply@localhost', to, subject, text });
    if (config.nodeEnv === 'test') testOutbox.push({ to, subject, text });
    return true;
  } catch (err) {
    console.error('[mailer] send failed:', err.code || err.message);
    return false;
  }
}

module.exports = { sendMail, testOutbox };
