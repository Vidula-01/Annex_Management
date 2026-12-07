const { AppError } = require('../utils/response');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,50}$/;
const PHONE_RE = /^[0-9+()\-\s]{7,30}$/;

/**
 * rules: { field: { required, type: string|email|username|phone|int|number|date|enum, max, min, values } }
 * Returns a cleaned object with only the declared fields; throws a 400 AppError on failure.
 */
function validate(body, rules) {
  const errors = [];
  const out = {};
  const src = body && typeof body === 'object' ? body : {};
  for (const [field, r] of Object.entries(rules)) {
    let v = src[field];
    if (typeof v === 'string') v = v.trim();
    if (v === undefined || v === null || v === '') {
      if (r.required) errors.push(`${field} is required`);
      continue;
    }
    switch (r.type || 'string') {
      case 'string':
        if (typeof v !== 'string') { errors.push(`${field} must be text`); break; }
        if (r.max && v.length > r.max) errors.push(`${field} must be at most ${r.max} characters`);
        if (r.min && v.length < r.min) errors.push(`${field} must be at least ${r.min} characters`);
        break;
      case 'email':
        if (typeof v !== 'string' || !EMAIL_RE.test(v) || v.length > 255) errors.push(`${field} must be a valid email`);
        else v = v.toLowerCase();
        break;
      case 'username':
        if (typeof v !== 'string' || !USERNAME_RE.test(v)) errors.push(`${field} must be 3-50 characters: letters, digits, dot, underscore or hyphen`);
        break;
      case 'phone':
        if (typeof v !== 'string' || !PHONE_RE.test(v)) errors.push(`${field} must be a valid phone number`);
        break;
      case 'int':
        v = Number(v);
        if (!Number.isInteger(v) || v < (r.min ?? 0)) errors.push(`${field} must be a whole number`);
        else if (r.max !== undefined && v > r.max) errors.push(`${field} must be at most ${r.max}`);
        break;
      case 'number':
        v = Number(v);
        if (!Number.isFinite(v) || v < (r.min ?? 0)) errors.push(`${field} must be a valid number`);
        break;
      case 'date':
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) errors.push(`${field} must be a date (YYYY-MM-DD)`);
        break;
      case 'enum':
        if (!r.values.includes(v)) errors.push(`${field} must be one of: ${r.values.join(', ')}`);
        break;
    }
    out[field] = v;
  }
  if (errors.length) throw new AppError(400, 'Validation failed', errors);
  return out;
}

module.exports = { validate };
