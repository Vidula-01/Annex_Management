const { AppError } = require('../utils/response');

function notFound(req, res) {
  res.status(404).json({ success: false, message: 'Not found', errors: [] });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, message: err.message, errors: err.errors || [], ...(err.code ? { code: err.code } : {}) });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'Malformed JSON body', errors: [] });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, message: 'A record with these unique values already exists', errors: [] });
  // Log only the message/code, never request bodies (they may contain passwords).
  console.error(`[error] ${req.method} ${req.path}: ${err.code || ''} ${err.message}`);
  res.status(500).json({ success: false, message: 'Internal server error', errors: [] });
}

module.exports = { notFound, errorHandler };
