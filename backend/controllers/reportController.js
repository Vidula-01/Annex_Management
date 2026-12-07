const { pool } = require('../config/db');
const { ok, asyncHandler } = require('../utils/response');

exports.dashboardStats = asyncHandler(async (req, res) => {
  const [[r]] = await pool.query("SELECT COUNT(*) total_residents, COALESCE(SUM(u.status='active'),0) active_residents FROM residents r JOIN users u ON u.id=r.user_id");
  const [[rooms]] = await pool.query("SELECT COUNT(*) total_rooms, COALESCE(SUM(status='available'),0) available_rooms FROM rooms");
  const [[beds]] = await pool.query("SELECT COUNT(*) total_beds, COALESCE(SUM(status='occupied'),0) occupied_beds, COALESCE(SUM(status='maintenance'),0) maintenance_beds FROM beds");
  const [[payments]] = await pool.query(`SELECT COUNT(*) payment_count,
      COALESCE(SUM(status='pending'),0) pending_payments, COALESCE(SUM(status='overdue'),0) overdue_payments,
      COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) total_paid,
      COALESCE(SUM(CASE WHEN status IN ('pending','overdue') THEN amount ELSE 0 END),0) outstanding_total,
      COALESCE(SUM(CASE WHEN status='paid' AND payment_date >= DATE_FORMAT(CURDATE(),'%Y-%m-01') THEN amount ELSE 0 END),0) collected_this_month,
      COALESCE(SUM(CASE WHEN status IN ('pending','overdue') AND payment_date >= DATE_FORMAT(CURDATE(),'%Y-%m-01') AND payment_date <= LAST_DAY(CURDATE()) THEN amount ELSE 0 END),0) due_this_month
    FROM payments`);
  const [[complaints]] = await pool.query("SELECT COALESCE(SUM(status IN ('pending','in_progress')),0) pending_complaints FROM complaints");
  const [[changes]] = await pool.query("SELECT COALESCE(SUM(status='pending'),0) pending_room_changes FROM room_change_requests");
  ok(res, { ...r, ...rooms, ...beds, ...payments, ...complaints, ...changes });
});

exports.reportPayments = asyncHandler(async (req, res) => {
  const [rows] = await pool.query("SELECT DATE_FORMAT(payment_date,'%Y-%m') month, status, COUNT(*) transactions, SUM(amount) amount FROM payments GROUP BY month, status ORDER BY month DESC LIMIT 120");
  ok(res, { rows });
});

exports.reportOccupancy = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(`SELECT rm.id, rm.room_number, rm.capacity, COUNT(b.id) beds, COALESCE(SUM(b.status='occupied'),0) occupied,
      COALESCE(SUM(b.status='available'),0) available FROM rooms rm LEFT JOIN beds b ON b.room_id=rm.id GROUP BY rm.id ORDER BY rm.room_number`);
  ok(res, { rows });
});

/** Outstanding dues: one row per resident with unpaid (pending or overdue) payments, biggest debt first. */
exports.reportDues = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(`SELECT r.id AS resident_id, r.full_name, rm.room_number,
      COUNT(*) invoices, COALESCE(SUM(p.status='overdue'),0) overdue_invoices, SUM(p.amount) outstanding, MIN(p.payment_date) oldest_due
    FROM payments p JOIN residents r ON r.id=p.resident_id
    LEFT JOIN allocations a ON a.resident_id=r.id AND a.status='active'
    LEFT JOIN beds b ON b.id=a.bed_id LEFT JOIN rooms rm ON rm.id=b.room_id
    WHERE p.status IN ('pending','overdue') GROUP BY r.id, r.full_name, rm.room_number ORDER BY outstanding DESC, oldest_due LIMIT 500`);
  ok(res, { rows });
});
