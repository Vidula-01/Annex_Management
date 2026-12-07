const { AppError } = require('../utils/response');

/**
 * Allocate a bed to a resident. MUST be called inside a transaction (conn from withTransaction).
 * Locks the bed + room rows, then enforces: bed free, room usable, capacity, one active bed per resident.
 * The UNIQUE indexes on allocations are a second line of defence against races.
 */
async function assignBed(conn, { residentId, bedId, startDate }) {
  const [beds] = await conn.query(
    `SELECT b.id, b.status AS bed_status, b.room_id, r.capacity, r.status AS room_status
       FROM beds b JOIN rooms r ON r.id = b.room_id WHERE b.id = ? FOR UPDATE`, [bedId]);
  const bed = beds[0];
  if (!bed) throw new AppError(404, 'Bed not found');
  if (bed.room_status === 'maintenance' || bed.room_status === 'inactive') throw new AppError(409, 'Room is not available for allocation');
  if (bed.bed_status !== 'available') throw new AppError(409, 'Bed is not available');

  const [[{ n: resActive }]] = await conn.query(
    "SELECT COUNT(*) AS n FROM allocations WHERE resident_id = ? AND status = 'active' FOR UPDATE", [residentId]);
  if (resActive > 0) throw new AppError(409, 'Resident already has an active allocation');

  const [[{ n: used }]] = await conn.query(
    `SELECT COUNT(*) AS n FROM allocations a JOIN beds b ON b.id = a.bed_id
      WHERE b.room_id = ? AND a.status = 'active'`, [bed.room_id]);
  if (used >= bed.capacity) throw new AppError(409, 'Room capacity would be exceeded');

  const [ins] = await conn.query(
    'INSERT INTO allocations (resident_id, bed_id, start_date) VALUES (?, ?, ?)', [residentId, bedId, startDate]);
  await conn.query("UPDATE beds SET status = 'occupied' WHERE id = ?", [bedId]);
  if (used + 1 >= bed.capacity) await conn.query("UPDATE rooms SET status = 'full' WHERE id = ? AND status = 'available'", [bed.room_id]);
  return ins.insertId;
}

/** End an active allocation and free the bed. Call inside a transaction. */
async function endAllocation(conn, allocationId, endDate) {
  const [rows] = await conn.query('SELECT id, bed_id, status FROM allocations WHERE id = ? FOR UPDATE', [allocationId]);
  const a = rows[0];
  if (!a) throw new AppError(404, 'Allocation not found');
  if (a.status !== 'active') throw new AppError(409, 'Allocation is already ended');
  await conn.query("UPDATE allocations SET status = 'ended', end_date = ? WHERE id = ?", [endDate, allocationId]);
  await conn.query("UPDATE beds SET status = 'available' WHERE id = ?", [a.bed_id]);
  await conn.query(
    "UPDATE rooms r JOIN beds b ON b.room_id = r.id SET r.status = 'available' WHERE b.id = ? AND r.status = 'full'", [a.bed_id]);
}

module.exports = { assignBed, endAllocation };
