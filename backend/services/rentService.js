const { pool } = require('../config/db');
const config = require('../config/env');
const { AppError } = require('../utils/response');
const { sendMail } = require('./mailer');

/**
 * Monthly rent invoices, built on the existing payments table (no schema change):
 *   - an invoice is a payment with status 'pending' and description 'Rent YYYY-MM'
 *   - payment_date holds the DUE date until the admin marks it paid
 * Everything here is idempotent, so running it twice (scheduler + button) never duplicates anything.
 */
const AUTO_RENT = '^Rent [0-9]{4}-[0-9]{2}$';
const { localDate, currentMonth, pad } = require('../utils/dates');
const dayNumber = (ymd) => { const [y, m, d] = ymd.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };

/**
 * Creates the missing invoice for every active resident with an active bed. Skips a resident when:
 *   - they already have an invoice for that month (any status, so a cancelled one stays cancelled), or
 *   - a 'paid' payment of at least the monthly rent is already recorded in that month (manual records
 *     made before this feature existed), so switching it on does not bill people twice.
 * The first month is billed in full. Returns the number of invoices created.
 */
async function generateRent(month = currentMonth()) {
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const monthStart = `${month}-01`, monthEnd = `${month}-${pad(lastDay)}`;
  const standardDue = `${month}-${pad(Math.min(config.rent.dueDay, lastDay))}`;
  const label = `Rent ${month}`;

  const conn = await pool.getConnection();
  try {
    const [[lock]] = await conn.query("SELECT GET_LOCK('annex_rent_generate', 10) AS got");
    if (!lock.got) throw new AppError(409, 'Rent generation is already running. Try again in a moment.');
    try {
      const [rows] = await conn.query(
        `SELECT a.id AS allocation_id, a.resident_id, a.start_date, rm.monthly_rent
           FROM allocations a
           JOIN beds b ON b.id = a.bed_id
           JOIN rooms rm ON rm.id = b.room_id
           JOIN residents r ON r.id = a.resident_id
           JOIN users u ON u.id = r.user_id
          WHERE a.status = 'active' AND u.status = 'active' AND rm.monthly_rent > 0 AND a.start_date <= ?
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.resident_id = a.resident_id AND p.description = ?)
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.resident_id = a.resident_id AND p.status = 'paid'
                              AND p.payment_date BETWEEN ? AND ? AND p.amount >= rm.monthly_rent)`,
        [monthEnd, label, monthStart, monthEnd]);
      for (const row of rows) {
        const due = row.start_date > standardDue ? row.start_date : standardDue;
        await conn.query(
          "INSERT INTO payments (resident_id, allocation_id, amount, payment_date, status, description) VALUES (?, ?, ?, ?, 'pending', ?)",
          [row.resident_id, row.allocation_id, row.monthly_rent, due, label]);
      }
      return rows.length;
    } finally {
      await conn.query("SELECT RELEASE_LOCK('annex_rent_generate')");
    }
  } finally {
    conn.release();
  }
}

/** Pending rent invoices more than RENT_GRACE_DAYS past their due date become 'overdue'. Returns the count. */
async function markOverdue(today = new Date()) {
  const cutoff = localDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - config.rent.graceDays));
  const [res] = await pool.query(
    "UPDATE payments SET status = 'overdue' WHERE status = 'pending' AND description REGEXP ? AND payment_date < ?",
    [AUTO_RENT, cutoff]);
  return res.affectedRows;
}

// No column tracks sent reminders (no schema change), so remember them in memory. After a restart on the
// same day a resident could receive the same reminder again; reminders go out only on the offsets below.
const sent = new Set();
const reminderOffsets = () => [...(config.rent.reminderDaysBefore > 0 ? [config.rent.reminderDaysBefore] : []), 0, -3, -7, -14];
const rs = (n) => 'Rs. ' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Emails residents with an unpaid rent invoice N days before the due date, on it, and 3/7/14 days after. */
async function sendReminders(today = new Date()) {
  if (config.nodeEnv !== 'test' && !config.smtp.host) return 0; // email is not configured: skip quietly
  const todayNum = dayNumber(localDate(today));
  const [[settings]] = await pool.query('SELECT annex_name FROM website_settings WHERE id = 1');
  const annex = (settings && settings.annex_name) || 'Annex management';
  const [rows] = await pool.query(
    `SELECT p.id, p.amount, p.payment_date, p.description, r.full_name, u.email
       FROM payments p JOIN residents r ON r.id = p.resident_id JOIN users u ON u.id = r.user_id
      WHERE p.status IN ('pending', 'overdue') AND p.description REGEXP ? AND u.status = 'active'`, [AUTO_RENT]);
  const offsets = reminderOffsets();
  let count = 0;
  for (const p of rows) {
    const offset = dayNumber(p.payment_date) - todayNum; // > 0: days until due, < 0: days overdue
    const key = `${p.id}:${offset}`;
    if (!offsets.includes(offset) || sent.has(key)) continue;
    const due = p.payment_date.slice(0, 10);
    const [subject, line] = offset > 0
      ? [`Rent reminder: ${p.description} is due on ${due}`, `This is a reminder that your rent is due in ${offset} day${offset === 1 ? '' : 's'}.`]
      : offset === 0
        ? [`Rent due today: ${p.description}`, 'Your rent is due today.']
        : [`Overdue: ${p.description}`, `Your rent is now ${-offset} day${offset === -1 ? '' : 's'} overdue.`];
    const text = `Hello ${p.full_name},\n\n${line}\n\nAmount: ${rs(p.amount)}\nDue date: ${due}\n\nIf you have already paid, please ignore this message or contact management.\n\n${annex}\n`;
    if (await sendMail({ to: p.email, subject, text })) { sent.add(key); count++; }
  }
  return count;
}

/** The scheduled job: create this month's invoices, flag late ones, send reminders. */
async function runDaily(today = new Date()) {
  const created = await generateRent(currentMonth(today));
  const overdue = await markOverdue(today);
  const reminders = await sendReminders(today);
  return { created, overdue, reminders };
}

module.exports = { generateRent, markOverdue, sendReminders, runDaily, currentMonth, localDate };

