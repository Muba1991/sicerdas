// validation/admins.js
// Validasi Admin (CommonJS + Joi)
// Menerima SKEMA LOKAL (username + password + roomId) — sesuai UI sekarang
// Opsional: juga mendukung SKEMA EMAIL (email + roomId) jika nanti dibutuhkan

const Joi = require('joi');

const objectIdSchema = Joi.string().pattern(/^[0-9a-fA-F]{24}$/).required();

function wantsJSON(req) {
  const ct = req.headers['content-type'] || '';
  const ac = req.headers['accept'] || '';
  return (
    req.xhr ||
    (req.path && req.path.startsWith('/api/')) ||
    ct.includes('application/json') ||
    ac.includes('application/json')
  );
}

function respondValidationError(req, res, details) {
  const message = Array.isArray(details)
    ? details.map(d => (d.message || String(d))).join('; ')
    : (details?.message || String(details) || 'Invalid payload');

  if (wantsJSON(req)) {
    // Balas 200 agar front-end fetch/axios kamu bisa menampilkan toast dari { ok:false }
    return res.status(200).json({ ok: false, error: 'validation_error', message });
  }
  req.flash('error', message);
  return res.redirect('back');
}

// --- Normalisasi alias field agar kompatibel dengan form lama/baru ---
function normalizeRoomId(body) {
  return body?.roomId ?? body?.room ?? null;
}

// --- Skema 1: LOKAL (username + password + roomId) ---
// Aturan username umum: huruf/angka/._- , 3..32 karakter
const localAdminSchema = Joi.object({
  username: Joi.string()
    .pattern(/^[a-zA-Z0-9._-]+$/)
    .min(3)
    .max(32)
    .required(),
  password: Joi.string().min(6).max(128).required(), // ubah min jadi 8 kalau mau lebih ketat
  roomId: objectIdSchema.label('roomId').required(),
  name: Joi.string().trim().max(64).optional(),
}).required();

// --- Skema 2: EMAIL (opsional masa depan) ---
const emailAdminSchema = Joi.object({
  email: Joi.string().email({ tlds: { allow: false } }).required(),
  roomId: objectIdSchema.label('roomId').required(),
  name: Joi.string().trim().max(64).optional(),
}).required();

// Gabungan: boleh LOCAL atau EMAIL
const createAdminSchema = Joi.alternatives().try(localAdminSchema, emailAdminSchema);

function validateCreateAdmin(req, res, next) {
  // Normalisasi alias room
  const raw = { ...req.body };
  raw.roomId = normalizeRoomId(req.body);

  const { error, value } = createAdminSchema.validate(raw, {
    abortEarly: false,
    stripUnknown: true, // buang field asing otomatis
  });
  if (error) return respondValidationError(req, res, error.details);

  // KUNCI: req.body harus tetap sesuai ekspektasi controller kamu sekarang.
  // - Jika skema LOKAL: { username, password, roomId, name? }
  // - Jika skema EMAIL (opsional): { email, roomId, name? } — controller lama mungkin abaikan ini.
  req.body = value;
  next();
}

function validateAdminIdParam(req, res, next) {
  const { error, value } = objectIdSchema.validate(req.params.id);
  if (error) return respondValidationError(req, res, [{ message: 'Invalid admin id' }]);
  req.params.id = value;
  next();
}

module.exports = {
  validateCreateAdmin,
  validateAdminIdParam,
};
