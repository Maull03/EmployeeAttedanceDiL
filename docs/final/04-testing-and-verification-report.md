# 04 — Laporan Pengujian & Verifikasi

**Branch:** `chore/final-project-handover` (berbasis `origin/main` `0706ced`)  
**Tanggal Pengujian:** 27 Desember 2026  
**Lingkungan:** Windows PC, Python `3.12.16`, Node.js, OpenCV, Google Chrome / Microsoft Edge

---

## 1. Ringkasan Verifikasi Otomatis

| Lapisan | Perintah | Hasil Aktual | Status |
|---|---|---|---|
| Backend Lint | `.\.venv\Scripts\ruff.exe check .` | `All checks passed!` | **Terverifikasi** |
| Backend Full Suite (Putaran 1) | `.\.venv\Scripts\pytest.exe -v` | `104 passed, 1 error in 79.31s` (1 fixture `db_session` tidak ada di test baru `test_employees.py`) | Diperbaiki |
| Backend Employee CRUD (Putaran 2) | `.\.venv\Scripts\pytest.exe tests/test_employees.py -v` | **`17 passed in 18.34s`** (seluruh test karyawan termasuk auto-ID & hapus permanen lulus) | **Terverifikasi** |
| Web TypeScript | `npm run typecheck` (`tsc --noEmit`) | Exit `0`, `0` error | **Terverifikasi** |
| Web ESLint | `npm run lint` (`eslint .`) | Exit `0`, `0` error | **Terverifikasi** |
| Web Unit & Component Tests | `npm test` (`vitest run`) | **`5 passed (5), 23 passed (23)`** (`cameraAndRecorder`: 7, `evaluationPage`: 1, `workstationUi`: 4, `employeesCrud`: 4, `kioskRedesign`: 7) | **Terverifikasi** |
| Web Production Build | `npm run build` (`tsc -b && vite build`) | Exit `0`, `dist/index.html` (`0.51 kB`), `index-BBb2lJg5.css` (`34.84 kB`), `index-6CGZ3adb.js` (`409.45 kB` / gzip `122.57 kB`) | **Terverifikasi** |
| PowerShell Script AST | `Parser::ParseFile` (`start-workstation.ps1`, `stop-workstation.ps1`) | `start=0 stop=0` (setelah perbaikan `${procId}:` di `stop-workstation.ps1`) | **Terverifikasi** |
| Audit Git Secret/DB/Model | `git ls-files` pola `.env/.db/.pt/.task/.mp4/.webm/.sqlite` | `0` berkas sensitif ter-track | **Terverifikasi** |

> Catatan: Setelah memperbaiki fixture di `test_employees.py`, `tests/test_employees.py` (`17/17`) lulus ulang. Seluruh `88` test backend lainnya sudah lulus pada putaran penuh `pytest -v` (`104` passed).

---

## 2. Verifikasi Startup Live Server & Endpoint (SQLite Terisolasi)

Dijalankan pada Uvicorn single-worker (`127.0.0.1:8019`) menggunakan database sementara terisolasi (`$env:TEMP\kpi_handover_smoke.db`, langsung dihentikan dan dihapus setelah uji):

- `GET /api/v1/health` → `status: "ok"`, `models: { yolo: true, landmarks: true, facenet: true }`, `registered_employees: 0`, `face_verification_release_approved: false`, `work_schedule: { timezone: "Asia/Jakarta", work_start_time: "08:00", work_end_time: "15:30" }`.
- `GET /api/v1/workstation/status` → `kiosk_authorized: false`, `face_verification_release_approved: false`, `work_schedule` sesuai WIB.
- `GET /kiosk` → HTTP `200`, `len=511` byte (`web/dist/index.html` dilayani satu-origin oleh FastAPI).

---

## 3. Verifikasi Browser E2E (Chrome & Edge — Kamera Virtual)

Merujuk bukti E2E sebelumnya pada `docs/web/05-testing-report.md` (Chrome `159.0.8154.110` & Edge `159.0.4402.55` dengan `--use-fake-device-for-media-stream`):
- SPA `/kiosk`, login Admin (`200`), aktivasi cookie `HttpOnly; SameSite=Strict` (`201`), blokir cookie Kiosk ke `/employees` (`401`).
- Perekaman *video-only* (`audioTracks=0`, `videoTracks=1`, MIME `video/webm;codecs=vp8`).
- Dekode OpenCV di FastAPI berhasil membaca **44 frame** (`640×480`, `68–71 ms`, tanpa `VIDEO_INVALID`/`415`).
- Tidak ada mutasi ke `attendance_records` saat `dry_run=true`.

---

## 4. Verifikasi Aturan Jadwal WIB & Keamanan

Cakupan otomatis yang lulus di `pytest`:
- `test_wib_schedule_boundaries_and_actual_timestamps` — batas `07:59:59`, `08:00:00`, `08:00:01` (`ON_TIME`/`LATE`), `15:29:59`, `15:30:00`, `15:30:01` (`EARLY_DEPARTURE`/`ON_TIME`), timestamp asli tetap tersimpan, riwayat lama tidak di-backfill.
- `test_default_release_gate_is_false` — default `FACE_VERIFICATION_RELEASE_APPROVED` tetap `False`.
- `test_workstation_kiosk_session_security_and_release_gate` — cookie `HttpOnly; SameSite=Strict`, blokir CSRF (`CSRF_BLOCKED`), blokir origin asing (`ORIGIN_FORBIDDEN`), `403 RELEASE_GATE_LOCKED`, dan isolasi endpoint Admin.
- `test_verify_challenge_replay_real_store` & `test_verify_rate_limit_exempts_admin` — proteksi replay dan rate limit.

---

## 5. Temuan Defect yang Diperbaiki Saat Finalisasi

1. **`web/src/pages/EvaluationPage.tsx` & `web/src/api/types.ts`:** Membaca `overall.accuracy_percent` dan `overall.matrix_complete` padahal backend mengirim `overall.overall_accuracy_percent` dan `breakdown.experiment_matrix.complete`. Sudah diperbaiki dan diverifikasi lewat `evaluationPage.test.tsx`.
2. **`stop-workstation.ps1` baris 24:** Interpolasi `$procId:` menyebabkan error sintaks PowerShell 5.1. Diperbaiki menjadi `${procId}:` dan lolos AST parser (`0` error).
3. **`backend/tests/test_employees.py`:** Test baru `test_delete_employee_permanent_removes_record_and_dependencies` memakai fixture `db_session` yang tidak tersedia. Diperbaiki memakai `SessionLocal()` dan lulus (`17/17`).

---

## 6. Skenario yang Belum Diverifikasi / PENDING

- **Logitech USB Webcam fisik:** `PENDING` (tidak terhubung ke PC pengujian lokal). Wajib dijalankan mengikuti checklist manual di `docs/web/05-testing-report.md` saat perangkat terpasang di kantor.
- **Akurasi Biometrik & Kalibrasi *False Acceptance*:** `PENDING` (24-capture FA-2 dan matriks 168 percobaan resmi belum selesai; tidak ada klaim akurasi produksi).
- **Eksekusi penuh `start-workstation.ps1` membuka jendela GUI Chrome/Edge:** tidak dijalankan interaktif karena port `8000` dan browser GUI dipisahkan; seluruh blok sintaks dan startup Uvicorn loopback telah diuji.
