// routes/api.js
const express = require('express');
const router = express.Router();

const { ensureAuth, ensureSuper, ensureAdminOrSuper } = require('../middleware/auth');
const data = require('../controllers/dataController');

// Validasi (gunakan yang sudah kamu buat)
const { validateCreateRoom, validateRoomIdParam } = require('../validation/rooms');
const {
  validateCreateDevice,
  validateUpdateDevice,
  validateDeviceIdParam,
  // validateSetTemperature, // sengaja tidak dipakai agar tetap mendukung {temp|delta}
} = require('../validation/devices');

/* ====================== STATE ====================== */
router.get('/state', ensureAuth, data.apiState);

/* ====================== POWER ALL (SUPER) ====================== */
router.post('/power/all', ensureAuth, ensureSuper, data.toggleAllPower);

/* ====================== ROOMS ====================== */
router.get('/rooms', ensureAuth, ensureAdminOrSuper, data.roomsList);
router.post('/rooms', ensureAuth, ensureSuper, validateCreateRoom, data.roomsCreate);
router.delete('/rooms/:id', ensureAuth, ensureSuper, validateRoomIdParam, data.roomsDelete);
router.post('/rooms/:id/presence', ensureAuth, ensureAdminOrSuper, validateRoomIdParam, data.updatePresence);

/* ====================== ADMINS ====================== */
router.post('/admins', ensureAuth, ensureSuper, data.adminsCreate);
router.delete('/admins/:id', ensureAuth, ensureSuper, data.adminsDelete);

/* ====================== DEVICES ====================== */
router.post('/devices', ensureAuth, ensureSuper, validateCreateDevice, data.devicesCreate);
router.delete('/devices/:id', ensureAuth, ensureSuper, validateDeviceIdParam, data.devicesDelete);
router.patch('/devices/:id', ensureAuth, ensureSuper, validateDeviceIdParam, validateUpdateDevice, data.devicesUpdate);

router.patch('/devices/:id/toggle', ensureAuth, ensureAdminOrSuper, validateDeviceIdParam, data.toggleDevice);

// penting: TIDAK pakai validateSetTemperature agar tetap mendukung { temp | delta }
router.patch('/devices/:id/temperature', ensureAuth, ensureAdminOrSuper, validateDeviceIdParam, data.setAcTemp);

/* ===== Diagnostik / Integrasi (aman saat perangkat belum ada) ===== */
router.get('/devices/:id', ensureAuth, ensureAdminOrSuper, validateDeviceIdParam, data.getDevice);
router.post('/devices/:id/preview', ensureAuth, ensureAdminOrSuper, validateDeviceIdParam, data.previewDevicePayload);
router.post('/devices/:id/test-bridge', ensureAuth, ensureAdminOrSuper, validateDeviceIdParam, data.testDeviceBridge);

/* ====================== AUTOMATION (SUPER) ====================== */
router.get('/automation', ensureAuth, ensureSuper, data.getAutomation);
router.patch('/automation', ensureAuth, ensureSuper, data.setAutomation);

/* ====================== EXPORT CSV (SUPER) ====================== */
router.get('/export/rooms', ensureAuth, ensureSuper, data.exportRoomsCSV);
router.get('/export/devices', ensureAuth, ensureSuper, data.exportDevicesCSV);
router.get('/export/admins', ensureAuth, ensureSuper, data.exportAdminsCSV);

module.exports = router;
