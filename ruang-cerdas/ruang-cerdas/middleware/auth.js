function ensureAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.redirect('/login');
}

function ensureGuest(req, res, next) {
  if (req.session && req.session.user) {
    if (req.session.user.role === 'SUPER_ADMIN') return res.redirect('/super/control-sentral');
    return res.redirect('/admin/kontrol-perangkat');
  }
  next();
}

function ensureSuper(req, res, next) {
  if (req.session?.user?.role === 'SUPER_ADMIN') return next();
  req.flash('error', 'Akses ditolak: khusus Super Admin');
  return res.redirect('/');
}

function ensureAdminOrSuper(req, res, next) {
  if (req.session?.user && ['SUPER_ADMIN', 'ADMIN'].includes(req.session.user.role)) return next();
  req.flash('error', 'Silakan login');
  return res.redirect('/login');
}

module.exports = { ensureAuth, ensureGuest, ensureSuper, ensureAdminOrSuper };
