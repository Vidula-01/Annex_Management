const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const { loginLimiter, recoveryLimiter, contactLimiter } = require('../middleware/rateLimit');
const auth = require('../controllers/authController');
const residents = require('../controllers/residentController');
const admins = require('../controllers/adminController');
const rooms = require('../controllers/roomController');
const allocations = require('../controllers/allocationController');
const payments = require('../controllers/paymentController');
const complaints = require('../controllers/complaintController');
const notices = require('../controllers/noticeController');
const roomChanges = require('../controllers/roomChangeController');
const settings = require('../controllers/settingsController');
const contact = require('../controllers/contactController');
const reports = require('../controllers/reportController');

module.exports = function buildRoutes(limits = {}) {
  const api = express.Router();
  const adminOnly = [authenticate(), authorize('admin')];
  const residentOnly = [authenticate(), authorize('resident')];

  // Auth (public endpoints are rate-limited)
  api.post('/auth/login', loginLimiter(limits.login), auth.login);
  api.post('/auth/logout', auth.logout);
  api.get('/auth/me', authenticate({ allowPasswordChange: true }), auth.me);
  api.post('/auth/change-password', authenticate({ allowPasswordChange: true }), auth.changePassword);
  api.post('/auth/forgot-password', recoveryLimiter(limits.recovery), auth.forgotPassword);
  api.post('/auth/verify-otp', recoveryLimiter(limits.recovery ? limits.recovery * 6 : 30), auth.verifyOtp);
  api.post('/auth/reset-password', recoveryLimiter(limits.recovery ? limits.recovery * 6 : 30), auth.resetPassword);

  // Admin: residents
  api.get('/residents', adminOnly, residents.list);
  api.post('/residents', adminOnly, residents.create);
  api.get('/residents/:id', adminOnly, residents.get);
  api.put('/residents/:id', adminOnly, residents.update);
  api.patch('/residents/:id/status', adminOnly, residents.setStatus);
  api.post('/residents/:id/reset-password', adminOnly, residents.resetPassword);

  // Admin: admin accounts
  api.get('/admins', adminOnly, admins.list);
  api.post('/admins', adminOnly, admins.create);
  api.patch('/admins/:id/status', adminOnly, admins.setStatus);

  // Admin: rooms, beds, allocations
  api.get('/rooms', adminOnly, rooms.listRooms);
  api.post('/rooms', adminOnly, rooms.createRoom);
  api.put('/rooms/:id', adminOnly, rooms.updateRoom);
  api.delete('/rooms/:id', adminOnly, rooms.deleteRoom);
  api.get('/beds', adminOnly, rooms.listBeds);
  api.post('/beds', adminOnly, rooms.createBed);
  api.put('/beds/:id', adminOnly, rooms.updateBed);
  api.delete('/beds/:id', adminOnly, rooms.deleteBed);
  api.get('/allocations', adminOnly, allocations.list);
  api.post('/allocations', adminOnly, allocations.create);
  api.patch('/allocations/:id/end', adminOnly, allocations.end);

  // Resident self-service
  api.get('/resident/profile', residentOnly, residents.myProfile);
  api.get('/resident/available-rooms', residentOnly, rooms.residentAvailableRooms);

  // Payments: role-scoped reads; admin-only writes.
  api.get('/payments', authenticate(), payments.listPayments);
  api.get('/payments/export', adminOnly, payments.exportPayments);
  api.post('/payments', adminOnly, payments.createPayment);
  api.post('/payments/generate-rent', adminOnly, payments.generateRent);
  api.patch('/payments/:id', adminOnly, payments.updatePayment);

  // Complaints: residents submit/view their own; admin handles all.
  api.get('/complaints', authenticate(), complaints.listComplaints);
  api.post('/complaints', residentOnly, complaints.createComplaint);
  api.patch('/complaints/:id', adminOnly, complaints.updateComplaint);

  // Public catalogue (only active/available room information).
  api.get('/public/rooms', rooms.publicRooms);
  api.get('/public/rooms/:id', rooms.publicRoom);

  // Notices and public contact.
  api.get('/notices', notices.listNotices);
  api.get('/admin/notices', adminOnly, notices.listNotices);
  api.post('/notices', adminOnly, notices.createNotice);
  api.put('/notices/:id', adminOnly, notices.updateNotice);
  api.delete('/notices/:id', adminOnly, notices.deleteNotice);
  api.post('/contact', contactLimiter(limits.contact), contact.contact);
  api.get('/admin/contact-messages', adminOnly, contact.listContacts);

  // Room change requests.
  api.get('/room-change-requests', authenticate(), roomChanges.listRoomChanges);
  api.post('/room-change-requests', residentOnly, roomChanges.createRoomChange);
  api.patch('/room-change-requests/:id', adminOnly, roomChanges.updateRoomChange);
  api.patch('/room-change-requests/:id/cancel', residentOnly, roomChanges.cancelRoomChange);

  // Website configuration and management reports.
  api.get('/website-settings', settings.getSettings);
  api.put('/website-settings', adminOnly, settings.updateSettings);
  api.get('/reports/dashboard', adminOnly, reports.dashboardStats);
  api.get('/reports/payments', adminOnly, reports.reportPayments);
  api.get('/reports/occupancy', adminOnly, reports.reportOccupancy);
  api.get('/reports/dues', adminOnly, reports.reportDues);

  return api;
};

