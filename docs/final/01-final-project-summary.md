# 01 — Ringkasan Akhir Proyek

**Proyek:** Sistem Absensi Karyawan Berbasis YOLOv8, Active Liveness Detection, dan Pengenalan Wajah (`EmployeeAttedanceDiL`)  
**Institusi:** PT Hadi Scada Inovasindo  
**Tanggal Penyusunan:** 27 Desember 2026  
**Repositori:** https://github.com/Maull03/EmployeeAttedanceDiL  
**Branch Finalisasi:** `chore/final-project-handover` (berbasis `origin/main` `0706ced`)

---

## 1. Tujuan Proyek

Membangun sistem absensi karyawan *real-time* yang berjalan lokal tanpa layanan cloud pihak ketiga, memanfaatkan deteksi wajah YOLOv8, *active liveness detection* (kedip mata & toleh kepala berurutan) dengan MediaPipe FaceLandmarker, serta pencocokan embedding 512 dimensi FaceNet untuk mencatat kehadiran masuk dan pulang secara terstruktur sesuai jadwal kerja resmi WIB.

---

## 2. Evolusi & Arsitektur Akhir

Proyek berawal dari aplikasi mobile Android (**React Native + Expo** pada folder `frontend/`) dan kemudian disesuaikan dengan kebutuhan terbaru perusahaan menjadi **Web Workstation Lokal** pada satu PC kantor Windows (`web/` + `backend/`).

- **Frontend Utama (`web/`):** React 19, TypeScript, Vite 6, React Router 7, TanStack Query 5, Zustand 5, dilayani satu-origin oleh FastAPI dari `web/dist`.
- **Backend & AI (`backend/`):** Python `>=3.12`, FastAPI, Uvicorn (`--workers 1`), SQLite (`data/app.db`), YOLOv8 Face, MediaPipe FaceLandmarker, FaceNet (`InceptionResnetV1` VGGFace2, 512-d L2-normalized).
- **Perangkat Keras Target:** 1 PC Windows kantor, 1 Logitech USB Webcam, browser Google Chrome atau Microsoft Edge.
- **Arsip Mobile (`frontend/`):** Tetap dipertahankan utuh di repositori sebagai source code pengembangan sebelumnya; tidak menjadi platform operasional utama.

---

## 3. Fungsionalitas yang Telah Diserahkan

| Modul | Status Implementasi | Catatan |
|---|---|---|
| Autentikasi Admin JWT (`sessionStorage`) | Selesai | HS256, `bcrypt`, timeout `480` menit |
| Sesi Kiosk Workstation (`HttpOnly` cookie) | Selesai | `SameSite=Strict`, hash SHA-256 di DB, header CSRF `X-Workstation-Client: web`, terpisah dari Admin |
| Kiosk Absensi (`/` & `/kiosk`) | Selesai | Desain selaras `feat/ui-redesign`, auto-prioritas Logitech, video-only, `3-2-1` prep, rekam `5` detik, active liveness, deteksi status `dry_run` jujur |
| Dashboard Operasional (`/admin`) | Selesai | KPI harian, status 3 model AI, status sesi kiosk, tabel absensi hari ini |
| Manajemen Karyawan (`/admin/employees`) | Selesai | CRUD lengkap, **ID otomatis (`EMP001`, `EMP002`, …)** + opsi manual, modal Detail, Edit + status aktif, soft-delete/reaktivasi, hapus permanen terkonfirmasi, refresh `EmbeddingCache` |
| Registrasi Wajah 5 Pose (`/admin/face-registration`) | Selesai | Pose `front/left/right/up/down`, guard duplikat SHA-256, validasi `NO_FACE`, `MULTIPLE_FACES`, `FACE_TOO_SMALL`, `IMAGE_BLURRY` |
| Jadwal Kerja WIB (`Asia/Jakarta`) | Selesai | Masuk `<=08:00:00` `ON_TIME` / `>08:00:00` `LATE`; Pulang `<15:30:00` `EARLY_DEPARTURE` / `>=15:30:00` `ON_TIME` |
| Laporan & Ekspor CSV (`/admin/reports`) | Selesai | Ringkasan bulanan, detail harian, ekspor CSV 6 kolom default / 8 kolom terklasifikasi, proteksi formula injection |
| Evaluasi Biometrik (`/admin/evaluation`) | Selesai | Ringkasan 168 percobaan (`REAL`, `PRINT`, `SCREEN`), FAR/FRR/ARR/Accuracy/EER, ekspor CSV; bug kunci JSON `experiment_matrix.complete` & `overall_accuracy_percent` sudah diperbaiki |
| Pengaturan Workstation (`/admin/workstation`) | Selesai | Aktivasi/pencabutan sesi kiosk, uji webcam Logitech, status release gate |
| Skrip Operasional Windows | Selesai | `start-workstation.ps1` & `stop-workstation.ps1` (bug sintaks PowerShell `${procId}:` sudah diperbaiki) |

---

## 4. Dimensi Status Penyelesaian (Terpisah)

| Dimensi | Status | Keterangan |
|---|---|---|
| **Penyelesaian Perangkat Lunak (Software Implementation)** | **Selesai & Siap Diserahkan** | Seluruh modul web, backend, skrip lokal, migrasi DB, pengujian otomatis, dan dokumentasi serah terima tersedia. |
| **Kesiapan Produksi Biometrik (Biometric Production Readiness)** | **PENDING — Diserahkan ke Perusahaan** | Isu *False Acceptance* pada `FACE_MATCH_THRESHOLD=1.0` belum dikalibrasi tuntas; `FACE_VERIFICATION_RELEASE_APPROVED` tetap `false`; validasi fisik unit Logitech USB Webcam masih `PENDING`. |

Status resmi proyek ini adalah:
**"Implementasi perangkat lunak selesai dan diserahterimakan untuk kalibrasi biometrik lanjutan oleh tim teknis perusahaan."**

---

## 5. Keterbatasan Utama

1. **False Acceptance belum terselesaikan** (`FACE_MATCH_THRESHOLD=1.0`; detail pada [06-face-recognition-company-handover.md](06-face-recognition-company-handover.md)).
2. **Release gate terkunci** (`FACE_VERIFICATION_RELEASE_APPROVED=false`) sehingga transaksi absensi operasional diblokir (`403 RELEASE_GATE_LOCKED`) dan Kiosk berjalan dalam mode *dry-run*.
3. **Banner peringatan UI sedang disembunyikan** melalui flag `SHOW_RELEASE_GATE_BANNERS=false` (kode komponen tetap utuh dan kartu hasil Kiosk tetap menampilkan badge *Mode Uji Coba* saat `dry_run=true`).
4. **Pengujian fisik Logitech USB Webcam** berstatus `PENDING` (tidak terpasang pada PC pengujian saat finalisasi).
5. **Arsitektur satu workstation / satu worker** (`--workers 1` wajib karena `ChallengeStore`, `EmbeddingCache`, dan `_IpRateLimiter` disimpan di memori proses).
