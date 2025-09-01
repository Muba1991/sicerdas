// models/User.js
// Versi SSO-ready: dukung login lokal (username+password) & Google SSO (googleId+email)
// - Tidak mengubah alur login lokal kamu saat ini
// - Tambah kolom untuk SSO: email, googleId, authProvider, name, avatarUrl, status
// - Indeks unik "sparse" agar tidak tabrakan jika field masih null

const mongoose = require('mongoose');

const { Schema } = mongoose;

// Enum peran & status
const ROLES = ['SUPER_ADMIN', 'ADMIN'];
const STATUSES = ['ACTIVE', 'INVITED', 'DISABLED'];
const AUTH_PROVIDERS = ['local', 'google'];

const UserSchema = new Schema(
  {
    // --- Identitas dasar ---
    username: {
      type: String,
      trim: true,
      // username hanya WAJIB untuk authProvider 'local'
      required: function () {
        return this.authProvider === 'local';
      },
      unique: true,
      sparse: true, // biarkan null untuk user SSO
    },

    // Email dipakai untuk SSO Google (boleh diisi juga untuk user lokal)
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true, // biarkan null untuk user lokal lama yang belum punya email
    },

    // ID unik dari Google (OpenID "sub")
    googleId: {
      type: String,
      unique: true,
      sparse: true, // hanya ada pada user SSO
    },

    // Nama tampilan & avatar (opsional)
    name: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },

    // Auth provider saat ini
    authProvider: {
      type: String,
      enum: AUTH_PROVIDERS,
      default: 'local',
      index: true,
    },

    // Password hanya WAJIB untuk authProvider 'local'
    password: {
      type: String,
      required: function () {
        return this.authProvider === 'local';
      },
    },

    // --- Peran & otorisasi ---
    role: {
      type: String,
      enum: ROLES,
      required: true,
      default: 'ADMIN',
      index: true,
    },

    // Admin ruang: ruangan yang dikelola (untuk ADMIN)
    managedRoom: {
      type: Schema.Types.ObjectId,
      ref: 'Room',
    },

    // Status akun (untuk undangan/disable)
    status: {
      type: String,
      enum: STATUSES,
      default: 'ACTIVE',
      index: true,
    },

    // Metadata opsional untuk audit
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    invitedAt: { type: Date },
    disabledAt: { type: Date },
  },
  { timestamps: true }
);

// Indeks tambahan (sparse agar tidak konflik saat null)
UserSchema.index({ email: 1 }, { unique: true, sparse: true });
UserSchema.index({ googleId: 1 }, { unique: true, sparse: true });
UserSchema.index({ username: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('User', UserSchema);
