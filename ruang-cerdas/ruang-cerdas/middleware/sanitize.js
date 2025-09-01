// middleware/sanitize.js
// Membersihkan input dari script/tag berbahaya & trim string.
// Tidak mengubah nilai non-string; aman untuk angka/boolean/objek.

const xss = require('xss');

// Konfigurasi xss: kosongkan whitelist -> semua tag di-strip.
// (Jika suatu hari butuh tag tertentu, bisa ditambahkan di whiteList.)
const xssOptions = {
  whiteList: {},                 // tidak ada tag yang diizinkan
  stripIgnoreTag: true,          // hapus tag yang tidak dikenal
  stripIgnoreTagBody: ['script'] // hapus isi <script> ... </script>
};

function cleanValue(v) {
  if (typeof v === 'string') {
    const trimmed = v.trim();
    return xss(trimmed, xssOptions);
  }
  if (Array.isArray(v)) {
    return v.map(cleanValue);
  }
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) {
      out[k] = cleanValue(v[k]);
    }
    return out;
  }
  return v;
}

function sanitize() {
  return (req, res, next) => {
    try {
      if (req.body)  req.body  = cleanValue(req.body);
      if (req.query) req.query = cleanValue(req.query);
      if (req.params) req.params = cleanValue(req.params);
    } catch (e) {
      // Kalau ada error parsing, lanjutkan saja agar tidak mematahkan flow.
      // Handler di downstream bisa menangani validasi lebih lanjut.
      // console.warn('[sanitize] error:', e);
    }
    next();
  };
}

module.exports = sanitize;
