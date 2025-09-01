// validation/rooms.js
// Validasi input untuk Room (CommonJS + Joi)
// Perilaku: jika request API/JSON -> balas {ok:false,...} status 200 (agar UI fetch langsung bisa tampilkan toast)

const Joi = require('joi');

const roomCreateSchema = Joi.object({
  name: Joi.string().min(1).max(64).trim().required(),
  description: Joi.string().allow('', null).max(256).trim(),
}).required();

const roomUpdateSchema = Joi.object({
  name: Joi.string().min(1).max(64).trim(),
  description: Joi.string().allow('', null).max(256).trim(),
}).min(1);

const objectIdSchema = Joi.string().pattern(/^[0-9a-fA-F]{24}$/).required();

// Deteksi apakah request mengharapkan JSON (fetch/axios)
function wantsJSON(req) {
  const ct = req.headers['content-type'] || '';
  const ac = req.headers['accept'] || '';
  return (
    req.xhr ||
    req.path.startsWith('/api/') ||
    ct.includes('application/json') ||
    ac.includes('application/json')
  );
}

function respondValidationError(req, res, details) {
  const message = details?.map(d => d.message).join('; ') || 'Invalid payload';
  if (wantsJSON(req)) {
    // KUNCI: balas 200 agar front-end yg cek data.ok bisa menampilkan toast error
    return res.status(200).json({ ok: false, error: 'validation_error', message });
  }
  req.flash('error', message);
  return res.redirect('back');
}

function validateCreateRoom(req, res, next) {
  const { error, value } = roomCreateSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) return respondValidationError(req, res, error.details);
  req.body = value;
  next();
}

function validateUpdateRoom(req, res, next) {
  const { error, value } = roomUpdateSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) return respondValidationError(req, res, error.details);
  req.body = value;
  next();
}

function validateRoomIdParam(req, res, next) {
  const { error, value } = objectIdSchema.validate(req.params.id);
  if (error) return respondValidationError(req, res, [{ message: 'Invalid room id' }]);
  req.params.id = value;
  next();
}

module.exports = {
  validateCreateRoom,
  validateUpdateRoom,
  validateRoomIdParam,
};
