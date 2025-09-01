// routes/index.js
const express = require('express');
const router = express.Router();

const { ensureGuest, ensureAuth, ensureSuper, ensureAdminOrSuper } = require('../middleware/auth');
const views = require('../controllers/viewController');
const auth = require('../controllers/authController');
const { loginLimiter } = require('../middleware/rateLimit');

// --- Monitor CCTV (Super Admin saja)
router.get('/super/cctv', ensureAuth, ensureSuper, (req, res) => {
  return res.render('super/monitor-cctv', { user: req.session.user });
});

// --- Landing & Auth
router.get('/', views.landing);
router.get('/login', ensureGuest, auth.loginPage);
router.post('/login', ensureGuest, loginLimiter, auth.login);
router.get('/logout', (req, res) => {
  if (!req.session.user) return res.redirect('/');
  res.render('partials/logout-confirm', { title: 'Logout' });
});
router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

// --- Halaman Super Admin
router.get('/super/control-sentral', ensureAuth, ensureSuper, views.superControlSentral);
router.get('/super/daftar-perangkat', ensureAuth, ensureSuper, views.superDaftarPerangkat);
router.get('/super/kontrol-perangkat', ensureAuth, ensureSuper, views.superKontrolPerangkat);
router.get('/super/otomasi', ensureAuth, ensureSuper, views.superOtomasi);
router.get('/super/manajemen-data', ensureAuth, ensureSuper, views.superManajemenData);
router.get('/super/tools', ensureAuth, ensureSuper, (req, res) => {
  res.render('super/tools', { user: req.session.user });
});

// --- Halaman Admin
router.get('/admin/daftar-perangkat', ensureAdminOrSuper, views.adminDaftarPerangkat);
router.get('/admin/kontrol-perangkat', ensureAdminOrSuper, views.adminKontrolPerangkat);

module.exports = router;
