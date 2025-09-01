# Ruang Cerdas — Dinas Pendidikan Provinsi Sumatera Utara

Aplikasi fullstack (Node.js + Express + MongoDB + Socket.IO) untuk mengelola perangkat ruang (Lampu, AC, TV, CCTV) dengan role **Super Admin** dan **Admin**, UI estetik (Bootstrap 5), responsif, dan notifikasi (SweetAlert2).

## Fitur Utama
- Landing + Login (username/password, hashed dengan bcrypt)
- Sidebar estetik (muncul setelah login)
- Super Admin:
  - **Kontrol Sentral**: tombol power besar untuk ON/OFF semua perangkat (kecuali CCTV)
  - **Daftar Perangkat**: semua ruangan & perangkat
  - **Kontrol Perangkat**: kontrol manual per ruangan (Lampu/TV ON/OFF, AC ON/OFF & suhu, CCTV view placeholder)
  - **Otomasi**: matikan otomatis semua perangkat (kecuali CCTV) setelah X menit tanpa kehadiran
  - **Manajemen Data**: CRUD Ruangan, tambah Admin per Ruangan, tambah Perangkat
- Admin:
  - **Daftar Perangkat** & **Kontrol Perangkat** hanya untuk ruangannya, **tanpa CCTV**
- Notifikasi sukses/gagal dengan SweetAlert2
- Sinkronisasi status real-time (Socket.IO)

## Teknologi
- Frontend: HTML, EJS (server-side), Bootstrap 5, Font Awesome, SweetAlert2
- Backend: Node.js, Express.js, Socket.IO
- Database: MongoDB (Mongoose)
- Auth: express-session + bcryptjs

## Menjalankan Lokal
1. Siapkan MongoDB lokal berjalan di `mongodb://127.0.0.1:27017`.
2. Ekstrak ZIP ini, masuk ke folder, lalu:
   ```bash
   npm install
   cp .env.example .env
   # (opsional) edit .env
   npm start
   ```
3. Buka `http://localhost:3000`.
4. Login Super Admin (seed otomatis jika belum ada user):
   - **Username:** `superadmin`
   - **Password:** `admin123`

> **Catatan:** Tidak ada data ruangan/perangkat bawaan. Tambahkan melalui **Manajemen Data**.

## Catatan Integrasi Perangkat
- Integrasi BARDI/CCTV belum disambungkan; endpoint & struktur sudah siap untuk dihubungkan ke driver di masa depan.
- CCTV **tidak bisa dimatikan**; Super Admin hanya dapat membuka modal "Lihat Rekaman" (placeholder).

## Struktur Proyek (ringkas)
```
config/            # koneksi db
controllers/       # logic halaman & API
middleware/        # auth guard
models/            # Mongoose schema
routes/            # rute halaman & API
views/             # EJS (Bootstrap)
public/            # asset statis (css/js/images)
server.js          # entry server
```

Selamat mencoba! ✨
