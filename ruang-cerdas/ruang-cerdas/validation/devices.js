// validation/devices.js
// Validasi untuk Device (CommonJS + Joi)
// - CREATE: name/type/roomId wajib; acTemp hanya untuk AC; stream hanya untuk CCTV; bridge opsional
// - UPDATE: semua field opsional; acTemp & stream akan difinal check di controller sesuai tipe device
// - SET TEMP: untuk kontrol AC
// - Semua error untuk request API -> status 200 {ok:false} agar UI toast tetap berjalan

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
    return res.status(200).json({ ok: false, error: 'validation_error', message });
  }
  req.flash('error', message);
  return res.redirect('back');
}

// ---- Skema pendukung ----
const templateSchema = Joi.alternatives().try(
  Joi.object().unknown(true),
  Joi.string().max(2048)
);

const headersSchema = Joi.object().pattern(
  Joi.string().min(1).max(64),
  Joi.string().max(512)
);

const bridgeSchema = Joi.object({
  provider: Joi.string().valid('none', 'http', 'tuya', 'localtuya', 'bardi_ir', 'custom').default('none'),
  deviceKey: Joi.string().trim().max(128),
  baseUrl: Joi.string().uri({ allowRelative: false }).allow('', null),

  powerOn: templateSchema,
  powerOff: templateSchema,
  setTemp: templateSchema,
  setMode: templateSchema,

  headers: headersSchema,
  authToken: Joi.string().max(1024),

  timeoutMs: Joi.number().integer().min(100).max(60000).default(5000),
  retry: Joi.number().integer().min(0).max(5).default(2),

  verifySsl: Joi.boolean().default(true),
}).unknown(false);

const streamSchema = Joi.object({
  url: Joi.string().uri({ allowRelative: false }).required(),
  type: Joi.string().valid('hls', 'rtsp', 'http', 'dash', 'other').default('hls'),
  snapshotUrl: Joi.string().uri({ allowRelative: false }).allow('', null),
}).unknown(false);

// ---- CREATE device ----
const createDeviceSchema = Joi.object({
  name: Joi.string().min(1).max(64).trim().required(),
  type: Joi.string().valid('LAMP', 'AC', 'TV', 'CCTV').required(),
  roomId: objectIdSchema.label('roomId'),
  description: Joi.string().allow('', null).max(256).trim(),

  acTemp: Joi.when('type', {
    is: 'AC',
    then: Joi.number().integer().min(16).max(30),
    otherwise: Joi.forbidden(),
  }),

  bridge: bridgeSchema.optional(),

  stream: Joi.when('type', {
    is: 'CCTV',
    then: streamSchema.optional(),
    otherwise: Joi.forbidden(),
  }),

  metadata: Joi.object().unknown(true).optional(),
}).required();

// ---- UPDATE device (semua opsional) ----
const updateDeviceSchema = Joi.object({
  name: Joi.string().min(1).max(64).trim(),
  description: Joi.string().allow('', null).max(256).trim(),
  roomId: objectIdSchema.label('roomId').optional(),
  acTemp: Joi.number().integer().min(16).max(30).optional(), // controller akan cek tipe device
  bridge: bridgeSchema.optional(),
  stream: streamSchema.optional(), // controller akan cek tipe device
}).min(1); // harus ada minimal 1 field

// ---- SET TEMP ----
const setTemperatureSchema = Joi.object({
  temperature: Joi.number().integer().min(16).max(30).required(),
}).required();

// ---- Middleware ----
function validateCreateDevice(req, res, next) {
  const { error, value } = createDeviceSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) return respondValidationError(req, res, error.details);
  req.body = value;
  next();
}

function validateUpdateDevice(req, res, next) {
  const { error, value } = updateDeviceSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) return respondValidationError(req, res, error.details);
  req.body = value;
  next();
}

function validateDeviceIdParam(req, res, next) {
  const { error, value } = objectIdSchema.validate(req.params.id);
  if (error) return respondValidationError(req, res, [{ message: 'Invalid device id' }]);
  req.params.id = value;
  next();
}

function validateSetTemperature(req, res, next) {
  const { error, value } = setTemperatureSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) return respondValidationError(req, res, error.details);
  req.body = value;
  next();
}

module.exports = {
  validateCreateDevice,
  validateUpdateDevice,
  validateDeviceIdParam,
  validateSetTemperature,
};
