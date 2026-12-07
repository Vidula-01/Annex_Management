const { pool, withTransaction } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { assignBed, endAllocation } = require('../services/allocationService');
const { localDate } = require('../utils/dates');

exports.list = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT a.id, a.resident_id, r.full_name, a.bed_id, b.bed_number, rm.room_number, a.start_date, a.end_date, a.status
       FROM allocations a JOIN residents r ON r.id = a.resident_id JOIN beds b ON b.id = a.bed_id JOIN rooms rm ON rm.id = b.room_id
      ${['active', 'ended'].includes(req.query.status) ? 'WHERE a.status = ?' : ''} ORDER BY a.id DESC LIMIT 200`,
    ['active', 'ended'].includes(req.query.status) ? [req.query.status] : []);
  ok(res, { allocations: rows });
});

exports.create = asyncHandler(async (req, res) => {
  const d = validate(req.body, { resident_id: { required: true, type: 'int', min: 1 }, bed_id: { required: true, type: 'int', min: 1 }, start_date: { type: 'date' } });
  const id = await withTransaction(async (conn) => {
    const [[res1]] = await conn.query("SELECT r.id FROM residents r JOIN users u ON u.id = r.user_id WHERE r.id = ? AND u.status = 'active'", [d.resident_id]);
    if (!res1) throw new AppError(404, 'Active resident not found');
    return assignBed(conn, { residentId: d.resident_id, bedId: d.bed_id, startDate: d.start_date || localDate() });
  });
  ok(res, { allocation_id: id }, 'Bed allocated', 201);
});

exports.end = asyncHandler(async (req, res) => {
  const d = validate(req.body, { end_date: { type: 'date' } });
  await withTransaction((conn) => endAllocation(conn, req.params.id, d.end_date || localDate()));
  ok(res, {}, 'Allocation ended');
});

