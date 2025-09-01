// controllers/dataController.js

const bcrypt = require('bcryptjs');
const axios = require('axios');
const https = require('https');

const Room = require('../models/Room');
const Device = require('../models/Device');
const User = require('../models/User');
const Automation = require('../models/Automation');
const bridgeHelper = require('./bridge'); // <--- tambahkan baris ini

// DRY RUN: default AKTIF (tidak mengirim request ke bridge) kecuali .env BRIDGE_DRY_RUN=false
const DRY_RUN = (process.env.BRIDGE_DRY_RUN || 'true').toLowerCase() !== 'false';

// ====================== UTIL: AUTHZ ======================
function canControl(req, device) {
  if (req.session.user.role === 'SUPER_ADMIN') return true;
  return String(req.session.user.managedRoom) === String(device.room);
}

// ====================== UTIL: CSV ======================
function csvEscape(v) {
  if (v === null || v === undefined) v = '';
  v = String(v);
  if (v.includes('"')) v = v.replace(/"/g, '""');
  return `"${v}"`;
}
function csvLine(arr) {
  return arr.map(csvEscape).join(',');
}
function todayStr() {
  const d = new Date();
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ====================== UTIL: TEMPLATE & PREVIEW ======================
function safeJsonParse(v) {
  if (v == null) return undefined;
  if (typeof v === 'object') return v;
  const s = String(v).trim();
  if (!s) return undefined;
  if (s.startsWith('{') || s.startsWith('[')) {
    try { return JSON.parse(s); } catch { /* fallback string */ }
  }
  return s;
}

function replaceVars(input, vars) {
  if (input == null) return input;
  if (typeof input === 'string') {
    return input.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? ''));
  }
  if (Array.isArray(input)) return input.map(x => replaceVars(x, vars));
  if (typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) out[k] = replaceVars(v, vars);
    return out;
  }
  return input;
}

function joinUrl(base, path) {
  if (!base) return '';
  const b = base.endsWith('/') ? base.slice(0, -1) : base;
  if (!path) return b;
  const p = String(path).startsWith('/') ? path : '/' + path;
  return b + p;
}

function buildCurl({ method, url, headers, body }) {
  const parts = ['curl', '-X', (method || 'GET').toUpperCase(), JSON.stringify(url)];
  const h = headers || {};
  for (const [k, v] of Object.entries(h)) parts.push('-H', JSON.stringify(`${k}: ${v}`));
  if (body != null) {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    parts.push('--data', JSON.stringify(payload));
  }
  return parts.join(' ');
}

function normalizeTemplate(tplRaw) {
  const tpl = safeJsonParse(tplRaw) || {};
  return {
    method: (tpl.method || 'POST').toUpperCase(),
    path: tpl.path || '',
    body: tpl.body ?? undefined,
  };
}

// Kirim aksi ke bridge (atau kembalikan requestSpec saat DRY_RUN)
async function performBridgeAction(deviceObj, action, value) {
  try {
    const bridge = deviceObj.bridge || {};
    if (!bridge.provider || bridge.provider === 'none') return { skipped: true, reason: 'no_bridge' };
    if (!bridge.baseUrl) return { skipped: true, reason: 'no_base_url' };
    const tplRaw = bridge[action];
    if (!tplRaw) return { skipped: true, reason: 'no_template' };

    const tpl = normalizeTemplate(tplRaw);
    const vars = { deviceKey: bridge.deviceKey || '', value };
    const url = joinUrl(bridge.baseUrl, replaceVars(tpl.path, vars));
    const headers = { ...(bridge.headers || {}) };
    if (bridge.authToken && !headers['Authorization']) {
      headers['Authorization'] = /^bearer\s/i.test(bridge.authToken) ? bridge.authToken : `Bearer ${bridge.authToken}`;
    }
    let body = tpl.body != null ? replaceVars(tpl.body, vars) : undefined;

    const requestSpec = { method: tpl.method, url, headers, body };

    if (DRY_RUN) {
      // Tidak benar-benar mengirim—hanya preview untuk debugging
      return { dryRun: true, request: requestSpec };
    }

    const httpsAgent = url.startsWith('https://')
      ? new https.Agent({ rejectUnauthorized: bridge.verifySsl !== false })
      : undefined;

    const resp = await axios({
      method: requestSpec.method,
      url,
      headers,
      data: body,
      timeout: bridge.timeoutMs || 5000,
      httpsAgent,
      validateStatus: () => true,
    });

    const ok = resp.status >= 200 && resp.status < 400;
    return { dryRun: false, ok, status: resp.status, request: requestSpec };
  } catch (err) {
    return { dryRun: false, ok: false, error: err?.message || String(err) };
  }
}

// ====================== API: STATE ======================
async function apiState(req, res) {
  try {
    let roomsQuery = {};
    let devicesQuery = {};
    if (req.session.user.role === 'ADMIN') {
      roomsQuery = { _id: req.session.user.managedRoom };
      devicesQuery = { room: req.session.user.managedRoom };
    }
    const rooms = await Room.find(roomsQuery).lean();
    const devices = await Device.find(devicesQuery).populate('room').lean();
    res.status(200).json({ ok: true, rooms, devices, role: req.session.user.role });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

// ====================== POWER ALL (SUPER) ======================
async function toggleAllPower(req, res) {
  try {
    if (req.session.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ ok: false, error: 'Forbidden' });
    }
    const { action } = req.body; // 'ON' or 'OFF'
    const turnOn = action === 'ON';

    const devices = await Device.find({ type: { $ne: 'CCTV' } });
    for (const d of devices) {
      d.isOn = turnOn;
      await d.save();

      // Fire-and-forget panggil bridge per device
      const bridgeAction = turnOn ? 'powerOn' : 'powerOff';
      bridgeHelper.sendAction(d.toObject ? d.toObject() : d, bridgeAction)
        .then(r => {
          if (!r.ok && !r.dryRun) console.warn('[bridge] bulk toggle failed:', d._id, r);
        })
        .catch(e => console.warn('[bridge] bulk toggle error:', d._id, e?.message || e));
    }

    // Broadcast sekali untuk bulk update
    const io = req.app.get('io');
    io.emit('devices:bulkUpdate', { turnOn });

    req.flash('success', `Semua perangkat ${(turnOn ? 'dinyalakan' : 'dimatikan')} (kecuali CCTV)`);
    return res.json({ ok: true });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
}

// ====================== DEVICE: TOGGLE & SET TEMP ======================
async function toggleDevice(req, res) {
  try {
    const device = await Device.findById(req.params.id);
    if (!device) return res.status(404).json({ ok: false, error: 'Not found' });
    if (device.type === 'CCTV') return res.status(400).json({ ok: false, error: 'CCTV tidak dapat dimatikan' });
    if (!canControl(req, device)) return res.status(403).json({ ok: false, error: 'Forbidden' });

    // Ubah status di DB lebih dulu (agar UI realtime tetap lancar)
    device.isOn = !device.isOn;
    await device.save();

    // Broadcast ke klien lain
    req.app.get('io').emit('device:update', { id: device._id, isOn: device.isOn });

    // Panggil bridge (aman: DRY_RUN menghentikan request sebenarnya)
    const action = device.isOn ? 'powerOn' : 'powerOff';
    bridgeHelper.sendAction(device.toObject ? device.toObject() : device, action)
      .then(r => {
        if (!r.ok && !r.dryRun) {
          console.warn('[bridge] toggleDevice failed:', r);
        }
      })
      .catch(e => console.warn('[bridge] toggleDevice error:', e?.message || e));

    return res.json({ ok: true, device });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
}


async function setAcTemp(req, res) {
  try {
    const device = await Device.findById(req.params.id);
    if (!device) return res.status(404).json({ ok: false, error: 'Not found' });
    if (device.type !== 'AC') return res.status(400).json({ ok: false, error: 'Bukan AC' });
    if (!canControl(req, device)) return res.status(403).json({ ok: false, error: 'Forbidden' });

    let { temp, delta } = req.body;
    if (typeof delta !== 'undefined') {
      device.acTemp = Math.max(16, Math.min(30, device.acTemp + Number(delta)));
    } else if (typeof temp !== 'undefined') {
      device.acTemp = Math.max(16, Math.min(30, Number(temp)));
    }
    await device.save();

    // Broadcast
    req.app.get('io').emit('device:update', { id: device._id, acTemp: device.acTemp });

    // Panggil bridge untuk set suhu (aman via DRY_RUN)
    bridgeHelper.sendAction(device.toObject ? device.toObject() : device, 'setTemp', device.acTemp)
      .then(r => {
        if (!r.ok && !r.dryRun) {
          console.warn('[bridge] setAcTemp failed:', r);
        }
      })
      .catch(e => console.warn('[bridge] setAcTemp error:', e?.message || e));

    return res.json({ ok: true, device });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
}

// ====================== ROOMS ======================
async function roomsList(req, res) {
  try {
    const rooms = await Room.find().lean();
    res.status(200).json({ ok: true, rooms });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

async function roomsCreate(req, res) {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(200).json({ ok: false, error: 'validation_error', message: 'Nama ruangan wajib diisi.' });
    }
    const r = await Room.create({ name: String(name).trim() });
    req.flash('success', 'Ruangan ditambahkan');
    res.status(200).json({ ok: true, room: r });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

async function roomsDelete(req, res) {
  try {
    const id = req.params.id;
    await Device.deleteMany({ room: id });
    await Room.findByIdAndDelete(id);
    req.flash('success', 'Ruangan dihapus');
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

// ====================== ADMINS ======================
async function adminsCreate(req, res) {
  try {
    const { username, password, roomId } = req.body;
    if (!username || !password || !roomId) {
      return res.status(200).json({ ok: false, error: 'validation_error', message: 'Username, password, dan ruangan wajib.' });
    }
    const salt = await bcrypt.genSalt(10);
    const hashed = await bcrypt.hash(password, salt);
    const user = await User.create({ username, password: hashed, role: 'ADMIN', managedRoom: roomId });
    req.flash('success', 'Admin ditambahkan');
    res.status(200).json({ ok: true, user: { _id: user._id, username: user.username } });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

async function adminsDelete(req, res) {
  try {
    const id = req.params.id;
    await User.deleteOne({ _id: id, role: 'ADMIN' });
    req.flash('success', 'Admin dihapus');
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

// ====================== DEVICES: CREATE / DELETE / UPDATE ======================
async function devicesCreate(req, res) {
  try {
    const { name, type, roomId, description } = req.body;
    const acTemp = req.body.acTemp;
    const bridge = req.body.bridge;
    const stream = req.body.stream;

    if (!name || !type || !roomId) {
      const msg = 'Nama, tipe, dan ruangan wajib diisi.';
      return res.status(200).json({ ok: false, error: 'validation_error', message: msg });
    }

    const room = await Room.findById(roomId).select('_id');
    if (!room) {
      const msg = 'Ruangan tidak ditemukan.';
      return res.status(200).json({ ok: false, error: 'not_found', message: msg });
    }

    const payload = {
      name: String(name).trim(),
      type,
      room: room._id,
    };
    if (description) payload.description = String(description).trim();

    if (type === 'AC' && acTemp != null && acTemp !== '') {
      const num = Number(acTemp);
      if (Number.isFinite(num)) payload.acTemp = num;
    }

    // Bridge opsional
    if (bridge && typeof bridge === 'object') {
      const cleaned = { ...bridge };
      if (cleaned.baseUrl === '') delete cleaned.baseUrl;
      if (cleaned.deviceKey === '') delete cleaned.deviceKey;
      if (cleaned.authToken === '') delete cleaned.authToken;
      if (cleaned.headers && typeof cleaned.headers === 'object') {
        const h2 = {};
        for (const [k, v] of Object.entries(cleaned.headers)) {
          if (v != null && String(v).trim() !== '') h2[k] = String(v).trim();
        }
        cleaned.headers = Object.keys(h2).length ? h2 : undefined;
      }
      payload.bridge = cleaned;
    }

    // Stream CCTV opsional
    if (type === 'CCTV' && stream && typeof stream === 'object') {
      const s = {};
      if (stream.url) s.url = String(stream.url).trim();
      if (stream.type) s.type = String(stream.type).trim();
      if (stream.snapshotUrl) s.snapshotUrl = String(stream.snapshotUrl).trim();
      if (s.url) payload.stream = s;
    }

    const device = new Device(payload);
    await device.save();

    return res.status(200).json({ ok: true, message: 'Perangkat ditambahkan', device });
  } catch (err) {
    console.error('[devicesCreate] error:', err);
    return res.status(200).json({ ok: false, error: 'server_error', message: 'Gagal menambah perangkat.' });
  }
}

async function devicesDelete(req, res) {
  try {
    const id = req.params.id;
    await Device.findByIdAndDelete(id);
    req.flash('success', 'Perangkat dihapus');
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

// PATCH /api/devices/:id  (edit metadata)
async function devicesUpdate(req, res) {
  const id = req.params.id;
  try {
    const device = await Device.findById(id);
    if (!device) {
      return res.status(200).json({ ok: false, error: 'not_found', message: 'Perangkat tidak ditemukan.' });
    }

    const { name, description, roomId, acTemp, bridge, stream } = req.body;
    const updates = {};

    if (name != null) updates.name = String(name).trim();
    if (description != null) updates.description = String(description).trim();

    if (roomId) {
      const room = await Room.findById(roomId).select('_id');
      if (!room) return res.status(200).json({ ok: false, error: 'not_found', message: 'Ruangan tidak ditemukan.' });
      updates.room = room._id;
    }

    if (acTemp != null) {
      if (device.type !== 'AC') return res.status(200).json({ ok: false, error: 'validation_error', message: 'acTemp hanya untuk perangkat AC.' });
      const num = Number(acTemp);
      if (!Number.isFinite(num) || num < 16 || num > 30) {
        return res.status(200).json({ ok: false, error: 'validation_error', message: 'Nilai suhu harus 16–30.' });
      }
      updates.acTemp = num;
    }

    if (bridge && typeof bridge === 'object') {
      const cleaned = { ...bridge };
      if (cleaned.baseUrl === '') delete cleaned.baseUrl;
      if (cleaned.deviceKey === '') delete cleaned.deviceKey;
      if (cleaned.authToken === '') delete cleaned.authToken;
      if (cleaned.headers && typeof cleaned.headers === 'object') {
        const h2 = {};
        for (const [k, v] of Object.entries(cleaned.headers)) {
          if (v != null && String(v).trim() !== '') h2[k] = String(v).trim();
        }
        cleaned.headers = Object.keys(h2).length ? h2 : undefined;
      }
      updates.bridge = cleaned;
    }

    if (stream) {
      if (device.type !== 'CCTV') return res.status(200).json({ ok: false, error: 'validation_error', message: 'Stream hanya untuk perangkat CCTV.' });
      const s = {};
      if (stream.url) s.url = String(stream.url).trim();
      if (stream.type) s.type = String(stream.type).trim();
      if (stream.snapshotUrl) s.snapshotUrl = String(stream.snapshotUrl).trim();
      if (!s.url) return res.status(200).json({ ok: false, error: 'validation_error', message: 'Stream URL wajib diisi.' });
      updates.stream = s;
    }

    Object.assign(device, updates);
    await device.save();

    return res.status(200).json({ ok: true, message: 'Perangkat diperbarui.', device });
  } catch (err) {
    console.error('[devicesUpdate] error:', err);
    return res.status(200).json({ ok: false, error: 'server_error', message: 'Gagal memperbarui perangkat.' });
  }
}

// ====================== PRESENCE & AUTOMATION ======================
async function updatePresence(req, res) {
  try {
    const { present } = req.body; // boolean
    const room = await Room.findById(req.params.id);
    if (!room) return res.status(200).json({ ok: false, error: 'not_found', message: 'Ruangan tidak ditemukan.' });

    // Admin hanya boleh update ruangannya sendiri
    if (req.session.user.role === 'ADMIN' && String(req.session.user.managedRoom) !== String(room._id)) {
      return res.status(200).json({ ok: false, error: 'forbidden', message: 'Forbidden' });
    }

    room.presence = !!present;
    room.presenceLastSeen = new Date();
    await room.save();

    req.app.get('io').emit('room:update', { id: room._id, presence: room.presence, presenceLastSeen: room.presenceLastSeen });
    res.status(200).json({ ok: true, room });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

async function getAutomation(req, res) {
  try {
    const auto = await Automation.findOne();
    res.status(200).json({ ok: true, auto });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

async function setAutomation(req, res) {
  try {
    const { minutes } = req.body; // dari UI: angka menit
    const n = Math.max(1, Math.min(1440, Number(minutes) || 10));
    let auto = await Automation.findOne();
    if (!auto) auto = new Automation();
    auto.minutesWithoutPresence = n;
    await auto.save();
    req.flash('success', 'Otomasi disimpan');
    res.status(200).json({ ok: true, auto });
  } catch (e) {
    res.status(200).json({ ok: false, error: 'server_error', message: e.message });
  }
}

// ====================== DEVICES: TEST BRIDGE ======================
async function testDeviceBridge(req, res) {
  const id = req.params.id;
  try {
    const device = await Device.findById(id).lean();
    if (!device) {
      return res.status(200).json({ ok: false, error: 'not_found', message: 'Perangkat tidak ditemukan.' });
    }

    const bridge = device.bridge || {};
    if (!bridge.provider || bridge.provider === 'none') {
      return res.status(200).json({ ok: false, error: 'no_bridge', message: 'Bridge belum dikonfigurasi untuk perangkat ini.' });
    }
    if (!bridge.baseUrl) {
      return res.status(200).json({ ok: false, error: 'no_base_url', message: 'Base URL bridge belum diisi.' });
    }

    // GET ke baseUrl atau path dari powerOn jika ada
    let url = String(bridge.baseUrl).trim();
    try {
      if (bridge.powerOn && typeof bridge.powerOn === 'object' && bridge.powerOn.path) {
        const base = url.endsWith('/') ? url.slice(0, -1) : url;
        const path = String(bridge.powerOn.path).startsWith('/') ? bridge.powerOn.path : `/${bridge.powerOn.path}`;
        url = `${base}${path}`;
      }
    } catch { /* biarkan pakai baseUrl */ }

    const headers = { ...(bridge.headers || {}) };
    if (bridge.authToken && !headers['Authorization']) {
      headers['Authorization'] = /^bearer\s/i.test(bridge.authToken) ? bridge.authToken : `Bearer ${bridge.authToken}`;
    }

    const httpsAgent = url.startsWith('https://')
      ? new https.Agent({ rejectUnauthorized: bridge.verifySsl !== false })
      : undefined;

    const started = Date.now();
    const resp = await axios({
      method: 'GET',
      url,
      headers,
      timeout: bridge.timeoutMs || 5000,
      httpsAgent,
      validateStatus: () => true,
    });
    const ms = Date.now() - started;

    const ok = resp.status >= 200 && resp.status < 400;
    return res.status(200).json({
      ok,
      message: ok ? 'Bridge merespons.' : `Bridge merespons dengan status ${resp.status}`,
      status: resp.status,
      elapsedMs: ms,
      urlTested: url,
    });
  } catch (err) {
    console.error('[testDeviceBridge] error:', err?.message || err);
    return res.status(200).json({ ok: false, error: 'bridge_error', message: 'Gagal menghubungi bridge.' });
  }
}

// ====================== EXPORT CSV ======================
async function exportRoomsCSV(req, res) {
  try {
    const rooms = await Room.find({}).sort({ name: 1 }).lean();

    const header = ['_id', 'name', 'description', 'createdAt', 'updatedAt'];
    const lines = [csvLine(header)];
    for (const r of rooms) {
      lines.push(csvLine([
        r._id,
        r.name || '',
        r.description || '',
        r.createdAt || '',
        r.updatedAt || ''
      ]));
    }

    const csv = lines.join('\r\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="rooms-${todayStr()}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    console.error('[exportRoomsCSV]', err);
    return res.status(500).send('Export rooms gagal.');
  }
}

async function exportDevicesCSV(req, res) {
  try {
    const devices = await Device.find({})
      .populate('room', 'name')
      .sort({ createdAt: 1 })
      .lean();

    const header = [
      '_id','name','type','roomName','isOn','acTemp',
      'bridge.provider','bridge.deviceKey','bridge.baseUrl',
      'stream.url','stream.type','createdAt','updatedAt'
    ];
    const lines = [csvLine(header)];

    for (const d of devices) {
      const roomName = d.room && d.room.name ? d.room.name : '';
      const bridge = d.bridge || {};
      const stream = d.stream || {};
      lines.push(csvLine([
        d._id,
        d.name || '',
        d.type || '',
        roomName,
        d.isOn === true ? '1' : '0',
        d.type === 'AC' && Number.isFinite(d.acTemp) ? String(d.acTemp) : '',
        bridge.provider || '',
        bridge.deviceKey || '',
        bridge.baseUrl || '',
        stream.url || '',
        stream.type || '',
        d.createdAt || '',
        d.updatedAt || ''
      ]));
    }

    const csv = lines.join('\r\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="devices-${todayStr()}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    console.error('[exportDevicesCSV]', err);
    return res.status(500).send('Export devices gagal.');
  }
}

async function exportAdminsCSV(req, res) {
  try {
    const admins = await User.find({ role: 'ADMIN' })
      .populate('managedRoom', 'name')
      .sort({ createdAt: 1 })
      .lean();

    const header = ['_id','username','email','authProvider','status','roomName','name','createdAt','updatedAt'];
    const lines = [csvLine(header)];
    for (const u of admins) {
      const roomName = u.managedRoom && u.managedRoom.name ? u.managedRoom.name : '';
      lines.push(csvLine([
        u._id,
        u.username || '',
        u.email || '',
        u.authProvider || '',
        u.status || '',
        roomName,
        u.name || '',
        u.createdAt || '',
        u.updatedAt || ''
      ]));
    }

    const csv = lines.join('\r\n');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="admins-${todayStr()}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    console.error('[exportAdminsCSV]', err);
    return res.status(500).send('Export admins gagal.');
  }
}

// ====================== DEVICE DETAIL & PREVIEW ======================
async function getDevice(req, res) {
  try {
    const d = await Device.findById(req.params.id).populate('room', 'name').lean();
    if (!d) return res.status(200).json({ ok: false, error: 'not_found', message: 'Perangkat tidak ditemukan' });
    return res.status(200).json({ ok: true, device: d });
  } catch (err) {
    console.error('[getDevice] error:', err);
    return res.status(200).json({ ok: false, error: 'server_error', message: 'Gagal mengambil detail perangkat' });
  }
}

async function previewDevicePayload(req, res) {
  try {
    const device = await Device.findById(req.params.id).lean();
    if (!device) return res.status(200).json({ ok: false, error: 'not_found', message: 'Perangkat tidak ditemukan' });

    const { action, value } = req.body || {};
    if (!['powerOn', 'powerOff', 'setTemp'].includes(action)) {
      return res.status(200).json({ ok: false, error: 'validation_error', message: 'Aksi tidak valid.' });
    }
    if (action === 'setTemp' && !Number.isFinite(Number(value))) {
      return res.status(200).json({ ok: false, error: 'validation_error', message: 'Nilai suhu tidak valid.' });
    }

    const bridge = device.bridge || {};
    if (!bridge.provider || bridge.provider === 'none') {
      return res.status(200).json({ ok: false, error: 'no_bridge', message: 'Bridge belum dikonfigurasi.' });
    }

    const tplRaw = bridge[action];
    const tpl = safeJsonParse(tplRaw) || {};
    const method = (tpl.method || 'POST').toUpperCase();
    const path = tpl.path || '';
    const vars = { deviceKey: bridge.deviceKey || '', value: value };
    const baseUrl = bridge.baseUrl || '';
    const url = joinUrl(baseUrl, replaceVars(path, vars));

    const headers = { ...(bridge.headers || {}) };
    if (bridge.authToken && !headers['Authorization']) {
      headers['Authorization'] = /^bearer\s/i.test(bridge.authToken) ? bridge.authToken : `Bearer ${bridge.authToken}`;
    }

    let body = undefined;
    if (tpl.body != null) body = replaceVars(tpl.body, vars);

    const curl = buildCurl({ method, url, headers, body });
    return res.status(200).json({ ok: true, action, request: { method, url, headers, body }, curl });
  } catch (err) {
    console.error('[previewDevicePayload] error:', err);
    return res.status(200).json({ ok: false, error: 'server_error', message: 'Gagal membuat preview payload.' });
  }
}

// ====================== EXPORTS ======================
module.exports = {
  apiState,
  toggleAllPower,

  toggleDevice,
  setAcTemp,

  roomsList,
  roomsCreate,
  roomsDelete,

  adminsCreate,
  adminsDelete,

  devicesCreate,
  devicesDelete,
  devicesUpdate,

  updatePresence,

  getAutomation,
  setAutomation,

  testDeviceBridge,

  exportRoomsCSV,
  exportDevicesCSV,
  exportAdminsCSV,

  getDevice,
  previewDevicePayload,
};
