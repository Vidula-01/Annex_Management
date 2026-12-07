const { pool } = require('../config/db');
const { ok, AppError, asyncHandler } = require('../utils/response');
const { validate } = require('../validators');

// Single-installation website configuration (public read, admin write).
exports.getSettings = asyncHandler(async (req, res) => {
  const [[settings]] = await pool.query('SELECT * FROM website_settings WHERE id = 1');
  ok(res, { settings });
});

// Optional fields an admin may empty out again. The validator skips blank values, so these are handled separately.
const CLEARABLE = ['logo_path', 'about_text', 'contact_email', 'contact_phone', 'address', 'facilities', 'gallery_images', 'map_lat', 'map_lng'];
const isBlank = (v) => typeof v === 'string' && v.trim() === '';

exports.updateSettings = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    annex_name: { max: 120 }, logo_path: { max: 255 }, primary_color: { max: 9 }, secondary_color: { max: 9 }, about_text: { max: 10000 },
    contact_email: { type: 'email' }, contact_phone: { max: 30 }, address: { max: 255 }, facilities: { max: 5000 }, gallery_images: { max: 10000 }
  });
  for (const k of ['primary_color', 'secondary_color']) {
    if (d[k] && !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(d[k])) throw new AppError(400, `${k} must be a valid hex color`);
  }
  // Map pin: both or neither, within real latitude / longitude ranges.
  const lat = req.body.map_lat, lng = req.body.map_lng;
  if (!isBlank(lat) && lat !== undefined && lat !== null) {
    const n = Number(lat);
    if (!Number.isFinite(n) || n < -90 || n > 90) throw new AppError(400, 'map_lat must be a latitude between -90 and 90');
    d.map_lat = n.toFixed(6);
  }
  if (!isBlank(lng) && lng !== undefined && lng !== null) {
    const n = Number(lng);
    if (!Number.isFinite(n) || n < -180 || n > 180) throw new AppError(400, 'map_lng must be a longitude between -180 and 180');
    d.map_lng = n.toFixed(6);
  }
  const cleared = CLEARABLE.filter((k) => isBlank(req.body?.[k]));
  const fields = [...Object.keys(d), ...cleared];
  if (!fields.length) throw new AppError(400, 'No settings supplied');
  await pool.query(`UPDATE website_settings SET ${fields.map((k) => `${k}=?`).join(',')} WHERE id=1`,
    [...Object.keys(d).map((k) => d[k]), ...cleared.map(() => null)]);
  const [[settings]] = await pool.query('SELECT * FROM website_settings WHERE id = 1');
  ok(res, { settings }, 'Website settings updated');
});
