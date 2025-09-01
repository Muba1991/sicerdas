// controllers/authGoogleController.js
// Endpoint SSO Google: tidak mengganggu login lokal.
// Jika .env belum diset, endpoint akan balas {ok:false} (graceful).

const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');

function arrFromEnv(...keys) {
  const out = [];
  for (const k of keys) {
    const v = (process.env[k] || '').trim();
    if (v) out.push(...v.split(',').map(s => s.trim()).filter(Boolean));
  }
  // Unik
  return Array.from(new Set(out));
}

const CLIENT_IDS = arrFromEnv('GOOGLE_CLIENT_ID_ANDROID', 'GOOGLE_CLIENT_ID_IOS', 'GOOGLE_CLIENT_ID_WEB', 'GOOGLE_CLIENT_IDS');
const ALLOWED_DOMAINS = arrFromEnv('GOOGLE_ALLOWED_DOMAINS');

let oauthClient = null;
function getClient() {
  if (!oauthClient) oauthClient = new OAuth2Client(); // no client_id needed for verifyIdToken in recent versions
  return oauthClient;
}

function wantsJSON(req) {
  const ac = req.headers['accept'] || '';
  const ct = req.headers['content-type'] || '';
  return req.xhr || req.path.startsWith('/api/') || ac.includes('application/json') || ct.includes('application/json');
}

function sendOk(res, payload) {
  return res.status(200).json({ ok: true, ...payload });
}
function sendFail(req, res, message, extra = {}) {
  // Selaras dengan pola API lainnya: status 200 + ok:false agar front-end mudah menampilkan toast
  if (wantsJSON(req) || req.path.startsWith('/auth/google')) {
    return res.status(200).json({ ok: false, error: 'sso_error', message, ...extra });
  }
  req.flash('error', message);
  return res.redirect('/login');
}

exports.config = (req, res) => {
  // Info aman untuk klien (tanpa rahasia)
  return res.status(200).json({
    ok: true,
    audience: CLIENT_IDS,
    allowedDomains: ALLOWED_DOMAINS,
    enabled: CLIENT_IDS.length > 0,
  });
};

exports.exchange = async (req, res) => {
  try {
    if (!CLIENT_IDS.length) {
      return sendFail(req, res, 'SSO Google belum dikonfigurasi.');
    }
    const idToken = (req.body && req.body.idToken) ? String(req.body.idToken) : '';
    if (!idToken) {
      return sendFail(req, res, 'idToken wajib diisi.');
    }

    const ticket = await getClient().verifyIdToken({
      idToken,
      audience: CLIENT_IDS, // validasi "aud" terhadap daftar client_id yang diizinkan
    });
    const payload = ticket.getPayload(); // https://developers.google.com/identity/openid-connect/openid-connect#an-id-tokens-payload
    if (!payload) return sendFail(req, res, 'Token tidak valid.');

    const {
      sub: googleId,
      email,
      email_verified: emailVerified,
      name,
      picture,
      iss,
      aud,
      hd, // hosted domain, jika GSuite
    } = payload;

    // Validasi issuer & email
    if (!(iss === 'https://accounts.google.com' || iss === 'accounts.google.com')) {
      return sendFail(req, res, 'Issuer token tidak sah.');
    }
    if (!email || emailVerified === false) {
      return sendFail(req, res, 'Email Google belum terverifikasi.');
    }
    // Batasi domain (opsional)
    if (ALLOWED_DOMAINS.length) {
      const domain = String(email).split('@')[1] || '';
      if (!ALLOWED_DOMAINS.includes(domain)) {
        return sendFail(req, res, 'Domain email tidak diizinkan.', { domain });
      }
    }

    // Cari user berdasarkan googleId dulu, jika tidak ada coba berdasarkan email
    let user = await User.findOne({ $or: [{ googleId }, { email: email.toLowerCase() }] });

    if (!user) {
      // Tidak ditemukan → hanya boleh masuk jika sudah "diundang" sebelumnya (kebijakan kamu)
      // Untuk patuh kebijakan itu, kita tolak di sini:
      return sendFail(req, res, 'Email belum diundang. Minta Super Admin menambahkan akun Anda.');
    }

    // Jika ditemukan tapi DISABLED
    if (user.status === 'DISABLED') {
      return sendFail(req, res, 'Akun Anda dinonaktifkan.');
    }

    // Update field SSO pada user (link akun lokal ke Google)
    user.googleId = user.googleId || googleId;
    user.email = user.email || email.toLowerCase();
    user.authProvider = 'google';
    if (name && !user.name) user.name = name;
    if (picture && !user.avatarUrl) user.avatarUrl = picture;

    // Jika status INVITED → aktifkan pada login pertama
    if (user.status === 'INVITED') {
      user.status = 'ACTIVE';
      user.invitedAt = user.invitedAt || new Date();
    }

    await user.save();

    // Buat sesi sama seperti login lokal
    req.session.user = {
      _id: String(user._id),
      role: user.role,
      username: user.username || user.email, // untuk konsistensi UI kamu
      email: user.email,
      managedRoom: user.managedRoom ? String(user.managedRoom) : null,
      authProvider: user.authProvider,
      name: user.name,
      avatarUrl: user.avatarUrl,
    };

    return sendOk(res, {
      message: 'Login Google berhasil.',
      user: {
        id: String(user._id),
        role: user.role,
        email: user.email,
        username: user.username,
        name: user.name,
        avatarUrl: user.avatarUrl,
      },
    });
  } catch (err) {
    console.error('[SSO] exchange error:', err);
    return sendFail(req, res, 'Tidak dapat memverifikasi token Google.');
  }
};
