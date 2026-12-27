# 07 — Checklist Serah Terima Perusahaan

**Proyek:** Employee Attendance System (Web Workstation Lokal)  
**Institusi:** PT Hadi Scada Inovasindo  
**Branch Finalisasi:** `chore/final-project-handover`  
**Tanggal:** 27 Desember 2026

---

## 1. Item yang Diserahterimakan

- [x] Source code Web Frontend (`web/`) — Kiosk, Admin Dashboard, Employee CRUD + auto-ID `EMPxxx`, 5-pose Face Registration, Riwayat Absensi, Laporan & CSV, Evaluasi Biometrik (bug kunci JSON sudah diperbaiki), Pengaturan Workstation.
- [x] Source code Backend FastAPI (`backend/`) — API, layanan CV (YOLOv8, MediaPipe, FaceNet), auth Admin JWT & `kiosk_session`, migrasi aditif SQLite, jadwal WIB `08:00`/`15:30`.
- [x] Skrip operasional lokal (`start-workstation.ps1` & `stop-workstation.ps1`; bug sintaks PowerShell sudah diperbaiki).
- [x] Arsip source code mobile lama (`frontend/`) tetap tersimpan utuh.
- [x] Branch diagnostik FA-2 (`fix/face-recognition-false-acceptance`, commit `66a3460`) tetap tersimpan utuh di remote/lokal.
- [x] Dokumentasi akhir lengkap (`README.md` + `docs/final/01` s.d. `08`).
- [x] Template environment aman (`backend/.env.example`) tanpa secret produksi.
- [ ] File bobot model lokal (`backend/models/model.pt`, `face_landmarker.task`) — **diunduh via `scripts/download_model.py`** (di-ignore dari Git).
- [ ] File database lokal (`backend/data/app.db`) — **dibuat lokal di PC perusahaan** (di-ignore dari Git; kepemilikan penuh perusahaan).
- [ ] Pengujian fisik Logitech USB Webcam — **PENDING di perangkat perusahaan**.
- [ ] Kalibrasi empiris & persetujuan rilis biometrik (`FACE_VERIFICATION_RELEASE_APPROVED`) — **PENDING (dimiliki tim IT perusahaan)**.

---

## 2. Peta Branch Repositori

| Branch | Peran |
|---|---|
| `main` / `origin/main` | Cabang dasar produksi stabil (jangan di-push langsung tanpa review PR) |
| `chore/final-project-handover` | Branch finalisasi dokumentasi, perbaikan `EvaluationPage.tsx`, perbaikan `stop-workstation.ps1` |
| `fix/face-recognition-false-acceptance` | Branch alat diagnostik FA-2 (`find_top_k`, 4 strategi matching, `prepare_repro_db.py`, `run_repro_scan.py`) |
| `feat/web-workstation-clean` / `feat/ui-redesign` | Branch riwayat PR #2 dan PR #1 (sudah masuk ke `main`) |

---

## 3. Tanggung Jawab Setup & Pemeliharaan Perusahaan

1. Menyiapkan PC Windows kantor + Logitech USB Webcam + Chrome/Edge terbaru.
2. Mengisi `backend/.env` dengan `JWT_SECRET` dan `DEVICE_API_KEY` unik (bukan nilai default).
3. Menjalankan `scripts/download_model.py` dan `scripts/create_admin.py` pada PC kantor.
4. Melakukan backup rutin `backend/data/app.db` setelah `.\stop-workstation.ps1`.
5. Mengelola akun Admin dan mencabut sesi Kiosk bila terjadi pergantian perangkat.
6. Menjalankan roadmap kalibrasi di [06-face-recognition-company-handover.md](06-face-recognition-company-handover.md) sebelum mengubah `FACE_VERIFICATION_RELEASE_APPROVED=true`.

---

## 4. Lembar Pengesahan Serah Terima (Belum Ditandatangani)

> Bagian ini sengaja dibiarkan **belum ditandatangani / belum disetujui**. Pengesahan hanya sah setelah ditinjau dan ditandatangani oleh perwakilan PT Hadi Scada Inovasindo dan mahasiswa KP.

| Pihak | Nama | Jabatan | Tanda Tangan | Tanggal |
|---|---|---|---|---|
| Penyerah (Mahasiswa KP) | ______________________ | Pengembang KP | _________________ | ____________ |
| Penerima (Perusahaan) | ______________________ | Pembimbing Lapangan / IT | _________________ | ____________ |

**Status persetujuan produksi biometrik saat dokumen dibuat:** `BELUM DISETUJUI` (`FACE_VERIFICATION_RELEASE_APPROVED=false`).
