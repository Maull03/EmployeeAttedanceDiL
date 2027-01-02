# 03 — Panduan Pengguna Admin & Kiosk

Panduan operasional harian untuk Administrator, Operator Workstation, dan Karyawan pengguna Kiosk pada **Employee Attendance Web Workstation**.

---

## A. Panduan Administrator

### 1. Login Administrator
1. Buka `http://localhost:8000/admin/login` (atau klik tombol **Admin** di pojok kanan atas layar Kiosk).
2. Masukkan **Username Admin** dan **Password**.
3. Klik **Masuk ke Dashboard**. Token JWT disimpan di `sessionStorage` tab browser (`480` menit) dan otomatis terhapus saat tab ditutup atau klik **Keluar**.

### 2. Aktivasi Kiosk Browser & Uji Webcam Logitech
1. Buka menu **Workstation** (`/admin/workstation`).
2. Isi **Label Workstation** (contoh: `Lobby PC-01`).
3. Klik **Aktifkan Kiosk Browser Ini**. Server menerbitkan cookie `HttpOnly; SameSite=Strict` (`kiosk_session`, TTL 12 jam) yang hanya memberi izin operasi Kiosk.
4. Gunakan panel **Uji Webcam Logitech** untuk memverifikasi kamera terdeteksi (label berpola `logitech`/`logi` diprioritaskan otomatis).
5. Jika perangkat diganti atau diduga diakses pihak tidak berwenang, klik **Cabut Semua Sesi**.

### 3. Manajemen Karyawan & ID Otomatis (`EMPxxx`)
Buka menu **Karyawan** (`/admin/employees`). Fitur yang tersedia:
- **Filter & Pencarian:** tab `Semua` / `Aktif` / `Nonaktif` dan kolom pencarian kode atau nama.
- **Tambah Karyawan Baru:**
  - Klik **Tambah Karyawan**.
  - Checkbox **ID otomatis** aktif secara default dan menampilkan pratinjau ID berikutnya dari `GET /api/v1/employees/next-code` (contoh: `EMP005`, `EMP006`, mengikuti angka `EMP` tertinggi yang ada).
  - Nonaktifkan checkbox **ID otomatis** bila ingin memasukkan kode manual (unik; duplikat menghasilkan `409 EMPLOYEE_CODE_EXISTS`).
  - Isi **Nama Lengkap** (wajib) dan **Jabatan** (opsional), lalu klik **Simpan**.
- **Detail Karyawan:** klik tombol **Detail** atau nama karyawan untuk melihat kode, status, waktu dibuat/diperbarui (WIB), dan daftar pose wajah yang sudah terdaftar.
- **Edit Karyawan:** klik **Edit** untuk mengubah kode, nama, jabatan, dan checkbox **Status Aktif**. Perubahan status aktif otomatis menyegarkan `EmbeddingCache`.
- **Nonaktifkan / Aktifkan (Soft Delete):** klik **Nonaktifkan** untuk menonaktifkan karyawan tanpa menghapus riwayat absensi lama; filter **Nonaktif** lalu klik **Aktifkan** untuk memulihkan.
- **Hapus Permanen:** klik **Hapus** dan konfirmasi pada modal **Hapus Karyawan Permanen?** (tindakan ini menghapus data karyawan, `FaceEmbedding`, dan `AttendanceRecord` terkait secara permanen).

### 4. Registrasi Wajah 5 Pose
1. Buka menu **Registrasi Wajah** (`/admin/face-registration`) atau klik tombol **Wajah** pada baris karyawan.
2. Pilih karyawan aktif dari dropdown **`-- Pilih Karyawan Aktif --`**.
3. Pastikan pencahayaan depan merata dan jarak wajah `±50–100 cm` dari webcam.
4. Ambil lima pose berurutan:
   - `front` (**Depan**) — lihat lurus ke kamera.
   - `left` (**Sedikit ke kiri**) — toleh `±15°` ke kiri.
   - `right` (**Sedikit ke kanan**) — toleh `±15°` ke kanan.
   - `up` (**Sedikit ke atas**) — angkat dagu sedikit.
   - `down` (**Sedikit ke bawah**) — tundukkan kepala sedikit.
5. Sistem mencegah gambar identik antarpose (pengecekan hash SHA-256 di sisi browser).
6. Klik **Unggah & Daftarkan 5 Pose**. Backend membutuhkan minimal `3` pose valid (`REGISTER_MIN_VALID_IMAGES=3`).
7. Jika ada pose gagal, perbaiki sesuai kode validasi lalu klik **Ambil Ulang**:
   - `NO_FACE` — wajah tidak terdeteksi.
   - `MULTIPLE_FACES` — lebih dari satu wajah di frame.
   - `FACE_TOO_SMALL` — wajah terlalu kecil (`<100 px`).
   - `IMAGE_BLURRY` — gambar buram (kurang cahaya / goyang).

### 5. Riwayat Absensi, Laporan Bulanan & Ekspor CSV
- **Riwayat Absensi (`/admin/attendance`):** filter berdasarkan `Tanggal mulai`, `Tanggal akhir`, dan karyawan.
- **Laporan (`/admin/reports`):** pilih bulan (`YYYY-MM`), klik baris karyawan pada **Ringkasan Bulanan** untuk menyaring **Detail Harian**, lalu klik **Ekspor CSV** untuk mengunduh berkas UTF-8 8 kolom (`tanggal,kode,nama,jam_masuk,jam_pulang,durasi_menit,status_masuk,status_pulang`) dengan proteksi *formula injection*.
- **Evaluasi (`/admin/evaluation`):** pantau ringkasan matriks 168 percobaan (`REAL`, `PRINT`, `SCREEN`), FAR/FRR/ARR/Akurasi/EER, hapus trial individual bila perlu, dan ekspor CSV (`evaluasi.csv`).

---

## B. Panduan Karyawan & Kiosk

Karyawan **tidak memerlukan akun atau login**.

1. **Izin Kamera (Sekali Saja oleh Operator):** saat pertama kali membuka `http://localhost:8000/kiosk`, klik **Aktifkan Kamera** dan pilih *Allow* (izin video saja, tanpa mikrofon). Jika lebih dari satu kamera Logitech terhubung, pilih kamera utama pada banner pemilih.
2. **Pilih Tipe Absensi:** tekan tab **Masuk** (check-in) atau **Pulang** (check-out).
3. **Persiapan:** berdiri `50–100 cm` di depan webcam, pastikan hanya satu wajah di dalam bingkai oval, dan lepas masker/kacamata hitam.
4. **Mulai Pemindaian:** klik tombol **Mulai Pindai**.
5. **Persiapan (`3–2–1`) & Active Liveness (`5` detik):** ikuti instruksi besar di atas video:
   - **`Silakan berkedip`** — berkedip jelas 1–2 kali.
   - **`Tolehkan kepala ke kiri, lalu ke kanan`** — toleh jelas ke kiri lalu ke kanan.
   - **`Tolehkan kepala ke kanan, lalu ke kiri`** — toleh jelas ke kanan lalu ke kiri.
6. **Baca Hasil (tampil `4` detik lalu kembali siap):**
   - **Absensi Berhasil** — nama, kode, jenis absensi, status waktu (`Tepat Waktu`, `Terlambat`, atau `Pulang Cepat`), dan jam WIB.
   - **Verifikasi Uji Coba Berhasil** — muncul saat `FACE_VERIFICATION_RELEASE_APPROVED=false` disertai badge kuning **`Mode Uji Coba · Tidak disimpan ke database absensi`**.
   - **Absensi Ditolak** — baca pesan alasan berbahasa Indonesia lalu tekan **Ulangi**.

---

## C. Troubleshooting Cepat

| Gejala / Kode Error | Penyebab Umum | Solusi |
|---|---|---|
| `Server tidak terhubung` | Backend belum jalan atau port `8000` bentrok | Jalankan `.\start-workstation.ps1` (atau `.\stop-workstation.ps1` lalu start ulang). |
| `Izin Kamera Ditolak` | Izin kamera diblokir di Chrome/Edge | Klik ikon gembok/kamera di address bar → izinkan Kamera → klik **Coba Lagi**. |
| `Kamera Sedang Digunakan` | Aplikasi lain (Zoom/Teams/Camera) mengunci webcam | Tutup aplikasi/tab lain lalu klik **Coba Lagi**. |
| `Workstation belum diotorisasi` / `KIOSK_SESSION_INVALID` | Cookie kiosk belum aktif, dicabut, atau habis 12 jam | Login Admin → **Workstation** → **Aktifkan Kiosk Browser Ini**. |
| `RELEASE_GATE_LOCKED` (`403`) | `FACE_VERIFICATION_RELEASE_APPROVED` masih `false` | Perilaku pengamanan disengaja; gunakan mode demo/uji coba sampai kalibrasi FA disetujui perusahaan. |
| `NO_FACE` / `MULTIPLE_FACES` | Cahaya kurang, wajah tertutup, atau >1 orang di kamera | Perbaiki pencahayaan, hadap lurus, pastikan hanya 1 orang di depan kamera. |
| `LIVENESS_FAILED` | Gerakan kedip/toleh kurang jelas atau salah urutan | Ulangi dan ikuti instruksi besar secara jelas selama jendela `5` detik. |
| `CHALLENGE_EXPIRED` | Total durasi melewati `30` detik atau backend >1 worker | Mulai ulang pemindaian; pastikan Uvicorn berjalan dengan `--workers 1`. |
| `FACE_NOT_REGISTERED` | Wajah tidak cocok dengan karyawan aktif | Cek status aktif & kelengkapan registrasi 5 pose di Panel Admin. |
| `RATE_LIMITED` (`429`) | >10 scan per menit dari IP yang sama | Tunggu sekitar 1 menit lalu ulangi. |
| Absen berhasil tapi tidak masuk rekap | Release gate `false` (mode *dry-run*) | Cek badge **Mode Uji Coba** pada kartu hasil Kiosk dan status `FACE_VERIFICATION_RELEASE_APPROVED` di menu **Workstation**. |
