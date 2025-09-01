// server.js
require('dotenv').config();

const path = require('path');
const http = require('http');
const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const mongoose = require('mongoose');

// --- Hardening ringan (aman, non-breaking)
const helmet = require('helmet');
const hpp = require('hpp');
const compression = require('compression');

// ====== Koneksi MongoDB ======
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ruang-cerdas';
mongoose.connect(MONGODB_URI)
  .then(() => console.log('[mongo] connected'))
  .catch(err => {
    console.error('[mongo] connection error:', err.message);
    process.exit(1);
  });

// ====== App & Server & Socket.io ======
const app = express();
const server = http.createServer(app);
const io = require('socket.io')(server, { cors: { origin: '*' } });
app.set('io', io);

// ====== Helper: tryRequire untuk mount opsional ======
function tryRequire(p) {
  try { return require(p); } catch (e) { return null; }
}

// ====== Hardening (urutan penting) ======
app.disable('x-powered-by');
// Helmet default TANPA CSP agar tidak memblokir stream HLS/asset eksternal
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false, // aman untuk video & socket
}));
// Mencegah HTTP Parameter Pollution
app.use(hpp());
// Kompresi respons (hemat bandwidth)
app.use(compression());

// ====== View engine & static ======
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Perhatikan path /public di header.ejs & assets
app.use('/public', express.static(path.join(__dirname, 'public')));

// ====== Body parsers ======
app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: '1mb' }));

// ====== Session & Flash ======
const sessOptions = {
  secret: process.env.SESSION_SECRET || 'change_me_please',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 12, // 12 jam
  },
};
app.set('trust proxy', 1);
app.use(session(sessOptions));
app.use(flash());

// Expose flash & user ke views
app.use((req, res, next) => {
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.user = req.session.user || null;
  next();
});

// ====== Routes ======
const apiRoutes   = require('./routes/api');     // API (wajib ada)
const uiRoutes    = require('./routes/ui');      // UI tambahan (mis. /super/cctv jika ada di sini)
const indexRoutes = require('./routes/index');   // Halaman utama

// Opsional – tidak error jika file tak ada
const healthRoutes     = tryRequire('./routes/health');
const cspReportRoutes  = tryRequire('./routes/csp-report');
const authGoogleRoutes = tryRequire('./routes/auth-google');

// --- URUTAN MOUNT SANGAT PENTING ---
// 1) API dulu
app.use('/api', apiRoutes);

// 2) UI routes diletakkan sebelum router generik agar /super/cctv & /super/tools tidak ketimpa
app.use('/', uiRoutes);

// 3) Router lain
app.use('/', indexRoutes);
if (healthRoutes)     app.use('/', healthRoutes);
if (cspReportRoutes)  app.use('/', cspReportRoutes);
if (authGoogleRoutes) app.use('/', authGoogleRoutes);

// 404 PALING AKHIR
app.use((req, res) => {
  res.status(404).render('errors/404', { title: '404' });
});


// ====== Start Server ======
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`[server] running at http://localhost:${PORT}`);
});
