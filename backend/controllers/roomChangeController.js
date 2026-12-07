const { pool, withTransaction } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');
const { assignBed, endAllocation } = require('../services/allocationService');
const { residentIdForUser, enumRule, pageParams, pageMeta } = require('../utils/helpers');
const { localDate } = require('../services/rentService');
const notify = require('../services/notificationService');

// Residents with an active allocation can ask to move to another room; admin approves or rejects.
exports.listRoomChanges = asyncHandler(async (req, res) => {
  const admin = req.user.role === 'admin';
  const rid = admin ? null : await residentIdForUser(req.user.id);
  const where = [], args = [];
  if (rid) { where.push('q.resident_id = ?'); args.push(rid); }
  if (['pending', 'approved', 'rejected', 'cancelled'].includes(req.query.status)) { where.push('q.status = ?'); args.push(req.query.status); }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const p = pageParams(req.query, { limit: 50, max: 200 });
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM room_change_requests q ${clause}`, args);
  const [rows] = await pool.query(
    `SELECT q.*, r.full_name, rm.room_number AS requested_room
       FROM room_change_requests q JOIN residents r ON r.id = q.resident_id JOIN rooms rm ON rm.id = q.requested_room_id
       ${clause} ORDER BY q.created_at DESC, q.id DESC LIMIT ? OFFSET ?`, [...args, p.limit, p.offset]);
  ok(res, { requests: rows, pagination: pageMeta(p, total) });
});

exports.createRoomChange = asyncHandler(async (req, res) => {
  const d = validate(req.body, { requested_room_id: { required: true, type: 'int', min: 1 }, reason: { required: true, min: 5, max: 3000 } });
  const rid = await residentIdForUser(req.user.id);
  const [[alloc]] = await pool.query(
    "SELECT a.id, b.room_id FROM allocations a JOIN beds b ON b.id = a.bed_id WHERE a.resident_id = ? AND a.status = 'active'", [rid]);
  if (!alloc) throw new AppError(409, 'You need an active room allocation before requesting a change');
  if (alloc.room_id === d.requested_room_id) throw new AppError(409, 'You already live in that room');
  const [[room]] = await pool.query("SELECT id FROM rooms WHERE id = ? AND status NOT IN ('maintenance','inactive')", [d.requested_room_id]);
  if (!room) throw new AppError(404, 'Requested room is unavailable');
  const [[open]] = await pool.query("SELECT id FROM room_change_requests WHERE resident_id = ? AND status = 'pending' LIMIT 1", [rid]);
  if (open) throw new AppError(409, 'You already have a pending room change request. Cancel it first to submit another.');
  const [x] = await pool.query('INSERT INTO room_change_requests (resident_id, current_allocation_id, requested_room_id, reason) VALUES (?,?,?,?)',
    [rid, alloc.id, d.requested_room_id, d.reason]);
  ok(res, { request_id: x.insertId }, 'Room change request submitted', 201);
});

/**
 * Approval moves the resident atomically: the CURRENT active allocation is looked up from the resident (the
 * request's current_allocation_id can be NULL when its allocation row was removed, or stale after a
 * check-out), it is ended with the server's local date, and a free bed in the requested room is assigned.
 * Any failure rolls the whole thing back, so a resident is never left without a bed.
 */
exports.updateRoomChange = asyncHandler(async (req, res) => {
  const d = validate(req.body, { status: enumRule(['approved', 'rejected']), admin_response: { max: 3000 }, bed_id: { type: 'int', min: 1 } });
  const result = await withTransaction(async (conn) => {
    const [[q]] = await conn.query('SELECT * FROM room_change_requests WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!q) throw new AppError(404, 'Request not found');
    if (q.status !== 'pending') throw new AppError(409, 'Request has already been processed');
    const [[room]] = await conn.query('SELECT room_number FROM rooms WHERE id = ?', [q.requested_room_id]);

    if (d.status === 'approved') {
      const [[current]] = await conn.query(
        `SELECT a.id, b.room_id FROM allocations a JOIN beds b ON b.id = a.bed_id
          WHERE a.resident_id = ? AND a.status = 'active' FOR UPDATE`, [q.resident_id]);
      if (!current) throw new AppError(409, 'This resident no longer has an active allocation, so there is nothing to move');
      if (current.room_id === q.requested_room_id) throw new AppError(409, 'The resident already lives in the requested room');

      let bedId = d.bed_id;
      if (bedId) {
        const [[b]] = await conn.query('SELECT id, room_id FROM beds WHERE id = ?', [bedId]);
        if (!b || b.room_id !== q.requested_room_id) throw new AppError(400, 'Selected bed must belong to the requested room');
      } else {
        const [[b]] = await conn.query("SELECT id FROM beds WHERE room_id = ? AND status = 'available' ORDER BY id LIMIT 1 FOR UPDATE", [q.requested_room_id]);
        if (!b) throw new AppError(409, 'No available bed in the requested room');
        bedId = b.id;
      }
      const today = localDate();
      await endAllocation(conn, current.id, today);
      await assignBed(conn, { residentId: q.resident_id, bedId, startDate: today });
    }
    await conn.query('UPDATE room_change_requests SET status = ?, admin_response = ? WHERE id = ?', [d.status, d.admin_response || null, q.id]);
    return { residentId: q.resident_id, roomNumber: room ? room.room_number : '?' };
  });
  notify.roomChangeDecided(result.residentId, d.status, result.roomNumber, d.admin_response);
  ok(res, {}, `Room change request ${d.status}`);
});

exports.cancelRoomChange = asyncHandler(async (req, res) => {
  const rid = await residentIdForUser(req.user.id);
  const [x] = await pool.query("UPDATE room_change_requests SET status = 'cancelled' WHERE id = ? AND resident_id = ? AND status = 'pending'", [req.params.id, rid]);
  if (!x.affectedRows) throw new AppError(404, 'Pending request not found');
  ok(res, {}, 'Request cancelled');
});
