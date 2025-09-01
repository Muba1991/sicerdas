// routes/auth-google.js
const express = require('express');
const controller = require('../controllers/authGoogleController');

const router = express.Router();

// App shell akan memanggil ini dengan body: { idToken: "..." }
router.post('/auth/google/exchange', controller.exchange);

// (Opsional) untuk debug konfigurasi dari klien
router.get('/auth/google/config', controller.config);

module.exports = router;
