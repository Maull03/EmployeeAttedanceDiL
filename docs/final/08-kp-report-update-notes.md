# 08 — Catatan Pembaruan Laporan KP

Dokumen ini merangkum bagian-bagian laporan Kerja Praktik (KP) yang perlu disesuaikan agar akurat terhadap produk akhir yang diserahkan (**Web Workstation Lokal**, bukan lagi aplikasi mobile Android).

> **Catatan:** Dokumen ini bukan pengesahan pembimbing maupun persetujuan akademik. Sesuaikan format penulisan dengan pedoman kampus masing-masing.

---

## 1. Perubahan Arsitektur (Android → Web Workstation)

| Bagian Laporan KP | Deskripsi Lama (Mobile Android) | Deskripsi Baru (Aktual yang Diserahkan) |
|---|---|---|
| Platform Klien | React Native + Expo di HP Android (`frontend/`) | React 19 + TypeScript + Vite SPA di browser Chrome/Edge (`web/`) |
| Perangkat Input | Kamera depan Samsung Galaxy A12 (`480p` MP4) | Logitech USB Webcam pada 1 PC Windows (`640×480` WebM VP8 / MP4 via `MediaRecorder`) |
| Autentikasi Kiosk | `X-Device-Key` tertanam di `EXPO_PUBLIC_DEVICE_KEY` | Cookie sesi `HttpOnly; SameSite=Strict` (`kiosk_session`) yang diaktifkan Admin + header CSRF `X-Workstation-Client: web` |
| Hosting & Jaringan | Wi-Fi LAN / `adb reverse` (`0.0.0.0:8000`) | Same-origin loopback lokal (`127.0.0.1:8000`, Uvicorn `--workers 1`) dengan skrip `start-workstation.ps1` / `stop-workstation.ps1` |
| Arsip Kode Lama | — | Jelaskan bahwa `frontend/` tetap dipertahankan di repositori sebagai bukti iterasi pengembangan awal |

---

## 2. Pembaruan Fitur & Aturan Bisnis

- **Jadwal Kerja Resmi (`Asia/Jakarta` / WIB):**
  - Check-in: `<= 08:00:00` → `ON_TIME`; `> 08:00:00` → `LATE`.
  - Check-out: `< 15:30:00` → `EARLY_DEPARTURE`; `>= 15:30:00` → `ON_TIME`.
  - Absensi terlambat dan pulang cepat tetap dicatat (tanpa *grace period* maupun fitur penggajian).
- **Manajemen Karyawan & ID Otomatis:**
  - CRUD lengkap (Create dengan ID otomatis `EMPxxx` atau manual, Read + Detail modal, Update + status aktif, Soft Delete/Reaktivasi, Hapus Permanen terkonfirmasi dengan sinkronisasi `EmbeddingCache`).
- **Dekoding Video Browser (WebM VFR):**
  - Tambahan penanganan `CAP_PROP_FPS=1000.0` pada `backend/app/services/video.py` untuk menghitung `effective_fps` berbasis PTS span dari `MediaRecorder` Chromium.
- **Migrasi Database Aditif:**
  - `backend/app/db/migrations.py` menambahkan tabel `kiosk_sessions` dan kolom nullable `check_in_status` / `check_out_status` tanpa mengubah riwayat lama.
- **Desain Kiosk:**
  - Antarmuka Web Kiosk diselaraskan dengan bahasa desain `feat/ui-redesign` (Hybrid Apple Glassmorphism).

---

## 3. Pembaruan Metodologi Pengujian & Evaluasi

- **Pisahkan dua dimensi hasil:**
  1. **Pengujian Perangkat Lunak:** unit test backend (`pytest`), lint (`ruff`), TypeScript/ESLint/Vitest/build web, serta E2E Chrome/Edge dengan kamera virtual.
  2. **Evaluasi Biometrik:** jelaskan secara jujur bahwa dataset penuh 168 trial dan pengujian fisik Logitech USB Webcam belum diselesaikan dalam masa KP.
- **Jangan mencampur hasil:** bedakan pilot fisik berlabel (`subj_01` vs `unk_01`), telemetri historis tanpa label *ground truth* (`app.db` awal), dan pengujian sintetis.

---

## 4. Keterbatasan Sistem & Rencana Tindak Lanjut (Bab Penutup / Saran)

- Laporkan temuan **False Acceptance** secara terbuka: pada `FACE_MATCH_THRESHOLD=1.0`, pilot `unk_01` lolos pada jarak `0.8931` (`flat_nearest`), `0.9216` (`normalized_centroid`), dan `0.9032` (`top2_pose_mean`).
- Jelaskan keputusan keamanan mempertahankan **`FACE_VERIFICATION_RELEASE_APPROVED=false`** (sistem berjalan dalam mode demo/*dry-run* sampai kalibrasi disetujui).
- Cantumkan serah terima roadmap kalibrasi 5 tahap kepada tim teknis PT Hadi Scada Inovasindo (lihat [06-face-recognition-company-handover.md](06-face-recognition-company-handover.md)).
