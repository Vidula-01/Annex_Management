const { pool, withTransaction } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');

exports.listRooms = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT r.*, (SELECT COUNT(*) FROM beds b WHERE b.room_id = r.id) AS bed_count,
            (SELECT COUNT(*) FROM beds b WHERE b.room_id = r.id AND b.status = 'available') AS available_beds
       FROM rooms r ORDER BY r.room_number`);
  ok(res, { rooms: rows });
});

exports.createRoom = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    room_number: { required: true, max: 20 }, monthly_rent: { required: true, type: 'number', min: 0 },
    capacity: { required: true, type: 'int', min: 1, max: 50 }, description: { max: 2000 }, facilities: { max: 2000 }
  });
  const [ins] = await pool.query(
    'INSERT INTO rooms (room_number, monthly_rent, capacity, description, facilities) VALUES (?, ?, ?, ?, ?)',
    [d.room_number, d.monthly_rent, d.capacity, d.description || null, d.facilities || null]);
  const [[room]] = await pool.query('SELECT * FROM rooms WHERE id = ?', [ins.insertId]);
  ok(res, { room }, 'Room created', 201);
});

exports.listBeds = asyncHandler(async (req, res) => {
  const where = []; const params = [];
  if (req.query.room_id) { where.push('b.room_id = ?'); params.push(Number(req.query.room_id) || 0); }
  if (['available', 'occupied', 'maintenance'].includes(req.query.status)) { where.push('b.status = ?'); params.push(req.query.status); }
  const [rows] = await pool.query(
    `SELECT b.id, b.room_id, b.bed_number, b.status, r.room_number FROM beds b JOIN rooms r ON r.id = b.room_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.room_number, b.bed_number`, params);
  ok(res, { beds: rows });
});

exports.updateRoom = asyncHandler(async (req, res) => {
  const d = validate(req.body, { room_number: { max: 20 }, monthly_rent: { type: 'number', min: 0 }, capacity: { type: 'int', min: 1, max: 50 }, description: { max: 2000 }, facilities: { max: 2000 }, status: { type: 'enum', values: ['available','full','maintenance','inactive'] } });
  if (!Object.keys(d).length) throw new AppError(400, 'No changes supplied');
  await withTransaction(async conn => {
    const [[room]] = await conn.query('SELECT id, capacity FROM rooms WHERE id=? FOR UPDATE', [req.params.id]);
    if (!room) throw new AppError(404, 'Room not found');
    const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM beds WHERE room_id=?', [req.params.id]);
    if (d.capacity !== undefined && d.capacity < n) throw new AppError(409, 'Capacity cannot be lower than the existing number of beds');
    const keys = Object.keys(d); await conn.query(`UPDATE rooms SET ${keys.map(k=>`${k}=?`).join(',')} WHERE id=?`, [...keys.map(k=>d[k]), req.params.id]);
  });
  const [[room]] = await pool.query('SELECT * FROM rooms WHERE id=?', [req.params.id]); ok(res, { room }, 'Room updated');
});

exports.deleteRoom = asyncHandler(async (req,res) => {
  const [[row]] = await pool.query('SELECT COUNT(*) n FROM beds WHERE room_id=?', [req.params.id]);
  if (!row || row.n) throw new AppError(409, 'Remove all beds before deleting this room');
  const [x] = await pool.query('DELETE FROM rooms WHERE id=?', [req.params.id]);
  if (!x.affectedRows) throw new AppError(404, 'Room not found'); ok(res, {}, 'Room deleted');
});

exports.createBed = asyncHandler(async (req, res) => {
  const d = validate(req.body, { room_id: { required: true, type: 'int', min: 1 }, bed_number: { required: true, max: 20 } });
  const id = await withTransaction(async conn => {
    const [[room]] = await conn.query('SELECT id, capacity FROM rooms WHERE id = ? FOR UPDATE', [d.room_id]);
    if (!room) throw new AppError(404, 'Room not found');
    const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM beds WHERE room_id = ?', [d.room_id]);
    if (n >= room.capacity) throw new AppError(409, 'Room already has as many beds as its capacity');
    const [ins] = await conn.query('INSERT INTO beds (room_id, bed_number) VALUES (?, ?)', [d.room_id, d.bed_number]); return ins.insertId;
  });
  const [[bed]] = await pool.query('SELECT * FROM beds WHERE id = ?', [id]); ok(res, { bed }, 'Bed created', 201);
});

exports.updateBed = asyncHandler(async (req,res) => {
  const d = validate(req.body, { bed_number: { max: 20 }, status: { type: 'enum', values: ['available','maintenance'] } });
  if (!Object.keys(d).length) throw new AppError(400, 'No changes supplied');
  await withTransaction(async conn => {
    const [[bed]] = await conn.query('SELECT * FROM beds WHERE id=? FOR UPDATE', [req.params.id]);
    if (!bed) throw new AppError(404, 'Bed not found');
    if (d.status) { const [[a]] = await conn.query("SELECT id FROM allocations WHERE bed_id=? AND status='active'", [bed.id]); if (a) throw new AppError(409, 'An actively allocated bed cannot have its status changed'); }
    const keys=Object.keys(d); await conn.query(`UPDATE beds SET ${keys.map(k=>`${k}=?`).join(',')} WHERE id=?`, [...keys.map(k=>d[k]),bed.id]);
  }); ok(res, {}, 'Bed updated');
});

exports.deleteBed = asyncHandler(async(req,res)=>{
  const [[a]] = await pool.query('SELECT id FROM allocations WHERE bed_id=? LIMIT 1', [req.params.id]);
  if (a) throw new AppError(409, 'A bed with allocation history cannot be deleted');
  const [x]=await pool.query('DELETE FROM beds WHERE id=?', [req.params.id]); if(!x.affectedRows)throw new AppError(404,'Bed not found'); ok(res,{},'Bed deleted');
});


exports.publicRooms = asyncHandler(async (req,res) => {
  const [rooms] = await pool.query(`SELECT r.id,r.room_number,r.description,r.monthly_rent,r.capacity,r.facilities,
    COUNT(b.id) AS bed_count, SUM(b.status='available') AS available_beds
    FROM rooms r LEFT JOIN beds b ON b.room_id=r.id
    WHERE r.status='available' GROUP BY r.id HAVING available_beds > 0 OR bed_count=0 ORDER BY r.room_number`);
  ok(res,{rooms});
});

// One public room for the detail page. Same visibility rule as the list: available rooms with a free bed.
exports.publicRoom = asyncHandler(async (req, res) => {
  const [[room]] = await pool.query(`SELECT r.id,r.room_number,r.description,r.monthly_rent,r.capacity,r.facilities,
    COUNT(b.id) AS bed_count, SUM(b.status='available') AS available_beds
    FROM rooms r LEFT JOIN beds b ON b.room_id=r.id
    WHERE r.id=? AND r.status='available' GROUP BY r.id HAVING available_beds > 0`, [Number(req.params.id) || 0]);
  if (!room) throw new AppError(404, 'This room is not available right now');
  ok(res, { room });
});

// Rooms a resident may request to move to (free bed, not under maintenance).
exports.residentAvailableRooms = asyncHandler(async (req, res) => {
  const [rooms] = await pool.query(`SELECT r.id, r.room_number, r.monthly_rent, r.description, COUNT(b.id) available_beds
    FROM rooms r JOIN beds b ON b.room_id=r.id AND b.status='available'
    WHERE r.status NOT IN ('maintenance','inactive') GROUP BY r.id HAVING available_beds>0 ORDER BY r.room_number`);
  ok(res, { rooms });
});
