// validation/automation.js
// Validasi Otomasi: terima 'minutes' ATAU 'minutesWithoutPresence'
// Tanpa ubah front-end: balas {ok:false} status 200 jika gagal (agar toast tampil)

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

function respondValidationError(req, res, message) {
  const msg = message || 'Invalid payload';
  if (wantsJSON(req)) {
    return res.status(200).json({ ok: false, error: 'validation_error', message: msg });
  }
  req.flash('error', msg);
  return res.redirect('back');
}

function normalizeMinutes(body) {
  // Ambil dari beberapa kemungkinan nama field
  let raw =
    body.minutesWithoutPresence ??
    body.minutes ??
    body.minute ??
    body.timeoutMinutes ??
    body.timeout;

  if (raw === undefined || raw === null || raw === '') {
    return { error: 'Masukkan waktu (menit) wajib diisi.' };
  }

  // Konversi string -> number
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return { error: 'Waktu (menit) harus berupa angka.' };
  }

  // Bulatkan ke integer terdekat
  const minutes = Math.round(num);

  // Batas aman 1..1440 (1 hari)
  if (minutes < 1 || minutes > 1440) {
    return { error: 'Waktu (menit) harus antara 1 dan 1440.' };
  }

  return { value: minutes };
}

function validateAutomation(req, res, next) {
  const { value, error } = normalizeMinutes(req.body || {});
  if (error) return respondValidationError(req, res, error);

  // KUNCI: set KEDUA field agar kompatibel dengan controller lama
  req.body.minutesWithoutPresence = value;
  req.body.minutes = value;

  return next();
}

module.exports = { validateAutomation };
