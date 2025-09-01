// models/Device.js
// Device model – siap integrasi (bridge metadata) & CCTV stream
// Tidak mematahkan alur existing: field baru opsional dan punya default aman.

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ENUM tipe perangkat (sesuai yang sudah dipakai)
const DEVICE_TYPES = ['LAMP', 'AC', 'TV', 'CCTV'];

// ENUM kemampuan generik – agar UI/bridge berbasis "capabilities" (bisa dikembangkan)
const CAPABILITIES = ['power', 'temperatureSetpoint', 'mode', 'view'];

// Subschema: konfigurasi bridge (Node-RED/HTTP/Tuya/Custom)
const BridgeSchema = new Schema(
  {
    // Siapa penyedia bridge / cara kontrol
    provider: {
      type: String,
      enum: ['none', 'http', 'tuya', 'localtuya', 'bardi_ir', 'custom'],
      default: 'none',
    },

    // Identitas perangkat di sisi bridge (ID/Topic/Entity ID)
    deviceKey: { type: String, trim: true },

    // Base URL untuk HTTP bridge (mis. http://nas:1880) – opsional
    baseUrl: { type: String, trim: true },

    // Template payload utk aksi – bebas (akan diisi dari UI nanti)
    powerOn: { type: Schema.Types.Mixed },   // contoh: { method:'POST', path:'/switch', body:{ id:'{{deviceKey}}', on:true } }
    powerOff: { type: Schema.Types.Mixed },  // contoh: { method:'POST', path:'/switch', body:{ id:'{{deviceKey}}', on:false } }
    setTemp: { type: Schema.Types.Mixed },   // contoh: { method:'POST', path:'/ac/temp', body:{ id:'{{deviceKey}}', temp:'{{value}}' } }
    setMode: { type: Schema.Types.Mixed },   // opsional

    // Header tambahan utk HTTP bridge (Authorization, x-api-key, dsb.)
    headers: { type: Map, of: String },

    // Token sederhana (jika mau disimpan terpisah dari headers)
    authToken: { type: String, trim: true },

    // Timeout & retry saat panggil bridge
    timeoutMs: { type: Number, default: 5000 },
    retry: { type: Number, default: 2 },

    // Verifikasi SSL untuk HTTPS (bisa dimatikan jika pakai cert self-signed di LAN)
    verifySsl: { type: Boolean, default: true },
  },
  { _id: false }
);

// Subschema: info stream utk CCTV (view-only)
const StreamSchema = new Schema(
  {
    url: { type: String, trim: true },  // contoh HLS: https://.../cam01.m3u8  (RTSP sebaiknya diproksi jadi HLS)
    type: {
      type: String,
      enum: ['hls', 'rtsp', 'http', 'dash', 'other'],
      default: 'hls',
    },
    snapshotUrl: { type: String, trim: true }, // opsional thumbnail
  },
  { _id: false }
);

const DeviceSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, required: true, enum: DEVICE_TYPES, index: true },

    // Relasi ruangan
    room: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },

    // Status dasar – tetap dipertahankan agar kompatibel dengan UI/Controller existing
    isOn: { type: Boolean, default: false },

    // Khusus AC – suhu setpoint (batas wajar dikontrol controller + validator)
    acTemp: { type: Number, min: 16, max: 30 },

    // Deskripsi opsional
    description: { type: String, trim: true },

    // Kemampuan – jika tidak diisi, akan diisi otomatis di pre-validate sesuai type
    capabilities: [
      {
        type: String,
        enum: CAPABILITIES,
      },
    ],

    // Konfigurasi bridge (opsional) – diisi dari UI saat integrasi
    bridge: { type: BridgeSchema, default: () => ({ provider: 'none' }) },

    // Stream untuk CCTV (view-only)
    stream: { type: StreamSchema },

    // Metadata bebas tambahan jika dibutuhkan (tidak wajib)
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

// Index berguna untuk pencarian
DeviceSchema.index({ room: 1, type: 1, name: 1 });

// Isi default capabilities berdasarkan type jika kosong
DeviceSchema.pre('validate', function (next) {
  try {
    if (!Array.isArray(this.capabilities) || this.capabilities.length === 0) {
      switch (this.type) {
        case 'LAMP':
          this.capabilities = ['power'];
          break;
        case 'TV':
          this.capabilities = ['power'];
          break;
        case 'AC':
          this.capabilities = ['power', 'temperatureSetpoint'];
          break;
        case 'CCTV':
          this.capabilities = ['view'];
          // CCTV bersifat view-only; isOn tidak dipakai namun tetap dibiarkan untuk kompatibilitas
          break;
        default:
          this.capabilities = [];
      }
    }
    next();
  } catch (err) {
    next(err);
  }
});

module.exports = mongoose.model('Device', DeviceSchema);
