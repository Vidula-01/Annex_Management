class AppError extends Error {
  constructor(status, message, errors, code) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.code = code;
  }
}
const ok = (res, data = {}, message = 'Operation successful', status = 200) =>
  res.status(status).json({ success: true, message, data });
const fail = (res, status, message, errors = [], code) =>
  res.status(status).json({ success: false, message, errors, ...(code ? { code } : {}) });
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { AppError, ok, fail, asyncHandler };
