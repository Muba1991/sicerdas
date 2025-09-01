// middleware/rateLimit.js
// Kompatibel express-rate-limit v7 (wajib pakai ipKeyGenerator utk IPv6-safe)

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,   // 10 menit
  limit: 10,                  // max 10 percobaan tiap window (v7 pakai 'limit')
  standardHeaders: true,
  legacyHeaders: false,

  // Gabungkan IP (IPv6-safe) + username agar NAT (1 IP untuk banyak user) tetap adil
  keyGenerator: (req, res) => {
    const ipKey = ipKeyGenerator(req); // aman utk IPv6 & respect trust proxy
    const username =
      req.body && req.body.username
        ? String(req.body.username).toLowerCase()
        : 'anon';
    return `${ipKey}:${username}`;
  },

  handler: (req, res) => {
    if (req.accepts('html')) {
      req.flash('error', 'Terlalu banyak percobaan login. Coba lagi beberapa saat.');
      return res.redirect('/login');
    }
    return res.status(429).json({ ok: false, error: 'too_many_requests' });
  },
});

module.exports = { loginLimiter };
