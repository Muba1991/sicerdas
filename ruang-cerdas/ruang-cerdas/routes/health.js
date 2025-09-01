// routes/health.js
// Endpoint kesehatan aplikasi (aman, read-only)

const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

router.get('/healthz', (req, res) => {
  const mongoOk = mongoose.connection.readyState === 1;
  res.status(200).json({
    ok: true,
    mongo: mongoOk ? 'up' : 'down',
    ts: new Date().toISOString(),
    env: process.env.NODE_ENV || 'development',
    version: process.env.APP_VERSION || '1.0.0',
  });
});

module.exports = router;
