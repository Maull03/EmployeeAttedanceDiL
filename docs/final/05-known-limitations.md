# 05 — Keterbatasan & Risiko Operasional

Dokumen ini memaparkan secara transparan seluruh keterbatasan teknis dan operasional yang masih terbuka pada kondisi repositori `chore/final-project-handover`.

---

## 1. Masalah *False Acceptance* (BELUM TERSELESAIKAN)

- Ambang pencocokan produksi masih **`FACE_MATCH_THRESHOLD = 1.0`** dengan strategi *flat nearest-neighbor* atas seluruh sampel pose terdaftar.
- Pada pilot fisik dengan satu subjek asli (`subj_01`) dan satu subjek tidak terdaftar (`unk_01`), seluruh empat strategi matching meloloskan `unk_01` (`flat_nearest = 0.8931`, `normalized_centroid = 0.9216`, `top2_pose_mean = 0.9032`).
- Dataset reproduksi terkontrol 24-capture belum terselesaikan karena keterbatasan ketersediaan subjek uji tambahan.
- **Dampak:** Sistem **tidak boleh** digunakan untuk absensi operasional tanpa pengawasan sampai kalibrasi empiris perusahaan selesai.

---

## 2. Gerbang Rilis Biometrik (`FACE_VERIFICATION_RELEASE_APPROVED=false`)

- Default konfigurasi di `backend/app/core/config.py` tetap **`False`**.
- Saat bernilai `False`:
  - Permintaan `POST /api/v1/attendance/verify` dengan `dry_run=false` ditolak oleh backend (`HTTP 403 RELEASE_GATE_LOCKED`).
  - Web Kiosk otomatis mengirim `dry_run=true`. Percobaan tetap dicatat di `verification_attempts`, tetapi **tidak** membuat atau mengubah baris di `attendance_records`.
  - Kartu hasil Kiosk secara eksplisit menampilkan `"Verifikasi Uji Coba Berhasil"` dan badge `"Mode Uji Coba · Tidak disimpan ke database absensi"`.
- **Catatan Banner UI:** Flag `SHOW_RELEASE_GATE_BANNERS` di `web/src/components/ReleaseGateBanner.tsx` saat ini bernilai `false` untuk menyembunyikan banner kuning di atas Kiosk dan Admin. Komponen dan proteksi backend tetap utuh; ubah menjadi `true` jika tim perusahaan ingin banner selalu tampil.

---

## 3. Validasi Perangkat Keras Fisik Logitech USB Webcam — PENDING

- Seluruh pengujian browser otomatis (Chrome & Edge) dijalankan menggunakan stream kamera virtual Chromium (`--use-fake-device-for-media-stream`).
- PC pengujian lokal tidak memiliki webcam fisik Logitech USB terpasang (`Sony Camera (Imaging Edge)` dan `USB Camera` yang terdeteksi).
- Perlu diverifikasi langsung oleh tim perusahaan: string `MediaDeviceInfo.label` Logitech, auto-prioritas terhadap webcam internal, pemulihan cabut-colok USB (`devicechange`), registrasi 5 pose nyata, dan pemindaian blink/turn nyata.

---

## 4. Keterbatasan Browser & Format Video

- `MediaRecorder` pada Chromium menghasilkan WebM VP8 dengan *variable frame rate* (`CAP_PROP_FPS=1000.0`). Backend telah menambahkan perhitungan `effective_fps` berbasis PTS span (`backend/app/services/video.py`), tetapi perilaku dapat bervariasi pada versi browser/driver kamera tertentu.
- Browser wajib berjalan pada secure context `http://localhost:8000` (atau HTTPS) agar `navigator.mediaDevices.getUserMedia` aktif. Membuka lewat IP LAN HTTP biasa tanpa HTTPS akan diblokir browser.

---

## 5. Arsitektur Satu Workstation & Memori Proses

- `ChallengeStore`, `EmbeddingCache`, dan `_IpRateLimiter` disimpan di RAM proses Python.
- Server wajib dijalankan dengan `--workers 1`; me-restart server akan mengosongkan challenge aktif yang belum dipakai.
- `EmbeddingCache.refresh()` belum dilindungi read/write lock penuh saat pembaruan konkuren (dicatat dalam audit FA-1).
- Tidak ada sinkronisasi cloud, multi-cabang, manajemen cuti/libur, grace period, atau perhitungan penggajian.

---

## 6. Keterbatasan Data & Pemisahan Branch

- Alat diagnostik reproduksi FA-2 (`find_top_k`, `compare_matching_strategies`, `prepare_repro_db.py`, `run_repro_scan.py`) berada pada branch **`fix/face-recognition-false-acceptance`** (`66a3460`), bukan di `main`/`chore/final-project-handover`, agar perubahan eksperimental tidak masuk diam-diam ke kode produksi.
- Aplikasi mobile lama (`frontend/`) tetap tersimpan sebagai arsip namun tidak diperbarui untuk mendukung mekanisme cookie `kiosk_session` web.
