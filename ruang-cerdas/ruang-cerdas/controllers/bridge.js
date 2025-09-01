// controllers/bridge.js
const axios = require('axios');
const https = require('https');

const DRY_RUN = (process.env.BRIDGE_DRY_RUN || 'true').toLowerCase() !== 'false';

/** Utilities */
function safeJsonParse(v) {
  if (v == null) return undefined;
  if (typeof v === 'object') return v;
  const s = String(v).trim();
  if (!s) return undefined;
  if (s.startsWith('{') || s.startsWith('[')) {
    try { return JSON.parse(s); } catch { /* ignore */ }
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

/**
 * Membentuk request dari template bridge & kirim (jika DRY_RUN=false).
 * action: 'powerOn' | 'powerOff' | 'setTemp'
 * value : number (khusus setTemp)
 */
async function sendAction(device, action, value) {
  // CCTV tidak boleh dimatikan/diubah power → abaikan (kecuali mungkin snapshot, bukan scope).
  if (device.type === 'CCTV' && (action === 'powerOn' || action === 'powerOff')) {
    return { ok: true, skipped: 'cctv_power_locked' };
  }

  const bridge = device.bridge || {};
  if (!bridge.provider || bridge.provider === 'none') {
    return { ok: false, error: 'no_bridge', message: 'Bridge belum dikonfigurasi.' };
  }
  if (!bridge.baseUrl) {
    return { ok: false, error: 'no_base_url', message: 'Base URL bridge kosong.' };
  }

  // Ambil template aksi
  const tplRaw = bridge[action];
  const tpl = safeJsonParse(tplRaw) || {};
  const method = (tpl.method || 'POST').toUpperCase();
  const path = tpl.path || '';

  // Variabel tersedia untuk template
  const vars = {
    deviceKey: bridge.deviceKey || '',
    value: value,
  };

  const baseUrl = String(bridge.baseUrl).trim();
  const url = joinUrl(baseUrl, replaceVars(path, vars));

  // Headers
  const headers = { ...(bridge.headers || {}) };
  if (bridge.authToken && !headers['Authorization']) {
    headers['Authorization'] = /^bearer\s/i.test(bridge.authToken)
      ? bridge.authToken
      : `Bearer ${bridge.authToken}`;
  }

  // Body
  let body = undefined;
  if (tpl.body != null) {
    body = replaceVars(tpl.body, vars);
  }

  // Agent HTTPS (opsional verifikasi sertifikat)
  const httpsAgent = url.startsWith('https://')
    ? new https.Agent({ rejectUnauthorized: bridge.verifySsl !== false })
    : undefined;

  const request = { method, url, headers, data: body, timeout: bridge.timeoutMs || 5000, httpsAgent };

  if (DRY_RUN) {
    return { ok: true, dryRun: true, request };
  }

  try {
    const resp = await axios({ validateStatus: () => true, ...request });
    const ok = resp.status >= 200 && resp.status < 400;
    return {
      ok,
      status: resp.status,
      data: typeof resp.data === 'object' ? resp.data : String(resp.data || ''),
      request,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'bridge_error',
      message: err?.message || 'Gagal menghubungi bridge',
      request,
    };
  }
}

module.exports = {
  sendAction,
  DRY_RUN,
};
