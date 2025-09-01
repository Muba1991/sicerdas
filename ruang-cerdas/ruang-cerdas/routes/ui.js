// routes/ui.js
const express = require('express');
const router = express.Router();
const { ensureAuth, ensureSuper } = require('../middleware/auth');

// Halaman Monitor CCTV (khusus Super Admin)
router.get('/super/cctv', ensureAuth, ensureSuper, (req, res) => {
  res.render('super/monitor-cctv', { user: req.session.user });
});

module.exports = router;
