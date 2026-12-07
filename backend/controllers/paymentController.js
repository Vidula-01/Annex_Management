const { pool } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { residentIdForUser, enumRule, pageParams, pageMeta, isoDate } = require('../utils/helpers');
const rent = require('../services/rentService');

const STATUSES = ['pending', 'paid', 'overdue', 'cancelled'];
const METHODS = ['cash', 'bank_transfer', 'card', 'online'];

/** Builds the WHERE clause shared by the list and the CSV export. Residents only ever see their own rows. */
async function paymentFilter(req) {
  const admin = req.user.role === 'admin';
  const rid = admin ? Number(req.query.resident_id) || null : await residentIdForUser(req.user.id);
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const from = isoDate(req.query.from), to = isoDate(req.query.to);
  const where = [], args = [];
  if (!admin || rid) { where.push('p.resident_id = ?'); args.push(rid); }
  if (status) { where.push('p.status = ?'); args.push(status); }
  if (from) { where.push('p.payment_date >= ?'); args.push(from); }
  if (to) { where.push('p.payment_date <= ?'); args.push(to); }
  return { clause: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

exports.listPayments = asyncHandler(async (req, res) => {
  const { clause, args } = await paymentFilter(req);
  const p = pageParams(req.query, { limit: 50, max: 200 });
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM payments p ${clause}`, args);
  const [rows] = await pool.query(
    `SELECT p.*, r.full_name FROM payments p JOIN residents r ON r.id = p.resident_id ${clause}
      ORDER BY p.payment_date DESC, p.id DESC LIMIT ? OFFSET ?`, [...args, p.limit, p.offset]);
  ok(res, { payments: rows, pagination: pageMeta(p, total) });
});

// Spreadsheet formulas in text cells would run when the CSV is opened in Excel: neutralise them.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Admin CSV export of the (filtered) payments list; opens directly in Excel. */
exports.exportPayments = asyncHandler(async (req, res) => {
  const { clause, args } = await paymentFilter(req);
  const [rows] = await pool.query(
    `SELECT p.id, p.payment_date, r.full_name, p.amount, p.status, p.payment_method, p.reference_number, p.description
       FROM payments p JOIN residents r ON r.id = p.resident_id ${clause} ORDER BY p.payment_date DESC, p.id DESC LIMIT 20000`, args);
  const head = ['ID', 'Date', 'Resident', 'Amount', 'Status', 'Method', 'Reference', 'Description'];
  const csv = '\ufeff' + [head, ...rows.map((r) => [r.id, r.payment_date, r.full_name, r.amount, r.status, r.payment_method, r.reference_number, r.description])]
    .map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="payments.csv"' }).send(csv);
});

exports.createPayment = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    resident_id: { required: true, type: 'int', min: 1 }, amount: { required: true, type: 'number', min: 0.01 },
    payment_date: { required: true, type: 'date' }, payment_method: enumRule(METHODS, false), reference_number: { max: 60 },
    status: enumRule(STATUSES, false), description: { max: 255 }, allocation_id: { type: 'int', min: 1 }
  });
  const [[resident]] = await pool.query('SELECT id FROM residents WHERE id = ?', [d.resident_id]);
  if (!resident) throw new AppError(404, 'Resident not found');
  if (d.allocation_id) {
    // An allocation can only be billed to the resident it belongs to.
    const [[alloc]] = await pool.query('SELECT resident_id FROM allocations WHERE id = ?', [d.allocation_id]);
    if (!alloc) throw new AppError(404, 'Allocation not found');
    if (alloc.resident_id !== d.resident_id) throw new AppError(400, 'Allocation does not belong to this resident');
  }
  const [x] = await pool.query(
    'INSERT INTO payments (resident_id, allocation_id, amount, payment_date, payment_method, reference_number, status, description) VALUES (?,?,?,?,?,?,?,?)',
    [d.resident_id, d.allocation_id || null, d.amount, d.payment_date, d.payment_method || 'cash', d.reference_number || null, d.status || 'paid', d.description || null]);
  const [[payment]] = await pool.query('SELECT * FROM payments WHERE id = ?', [x.insertId]);
  ok(res, { payment }, 'Payment recorded', 201);
});

exports.updatePayment = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    status: enumRule(STATUSES), description: { max: 255 }, reference_number: { max: 60 },
    payment_method: enumRule(METHODS, false), payment_date: { type: 'date' }
  });
  const [x] = await pool.query(
    'UPDATE payments SET status=COALESCE(?,status), description=COALESCE(?,description), reference_number=COALESCE(?,reference_number), payment_method=COALESCE(?,payment_method), payment_date=COALESCE(?,payment_date) WHERE id=?',
    [d.status ?? null, d.description ?? null, d.reference_number ?? null, d.payment_method ?? null, d.payment_date ?? null, req.params.id]);
  if (!x.affectedRows) throw new AppError(404, 'Payment not found');
  ok(res, {}, 'Payment updated');
});

// Monthly rent: creates one pending 'Rent YYYY-MM' payment per active resident (idempotent) and flags late ones overdue.
exports.generateRent = asyncHandler(async (req, res) => {
  const d = validate(req.body, { month: { max: 7 } });
  const month = d.month || rent.currentMonth();
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new AppError(400, 'month must be in YYYY-MM format');
  const now = new Date();
  const idx = Number(m[1]) * 12 + Number(m[2]) - 1, cur = now.getFullYear() * 12 + now.getMonth();
  if (idx < cur - 12 || idx > cur + 1) throw new AppError(400, 'month must be within the last 12 months or next month');
  const created = await rent.generateRent(month);
  const overdue = await rent.markOverdue();
  ok(res, { month, created, overdue }, `Rent ${month}: ${created} invoice(s) created`);
});
