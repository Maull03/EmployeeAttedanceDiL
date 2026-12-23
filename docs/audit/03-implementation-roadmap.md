# 03 — Implementation Roadmap & Testing Strategy

**Target:** Menyelesaikan aplikasi hingga 100% sesuai kebutuhan `DRAFT KP 13 FULL.docx` tanpa scope creep (tanpa integrasi payroll, tanpa deteksi topeng 3D, tanpa perbandingan multi-algoritma).  
**Catatan Scope Platform Admin:** Fitur Admin sudah dibangun secara ekstensif di `frontend/src/app/admin/*`. Roadmap ini memprioritaskan penyelesaian aplikasi mobile + backend hingga E2E berjalan terlebih dahulu; pembangunan **Web Admin Dashboard terpisah** dimasukkan sebagai fase/opsi terpisah apabila disepakati sebagai kebutuhan wajib di atas modul admin mobile yang sudah ada.

---

## 1. Prioritized Implementation Phases

### Phase 1 — Foundation, Environment & Stabilization (Blocker Removal)
Memastikan repository bersih, environment Python/Node berjalan, model dasar tersedia, dan bug integrasi existing diperbaiki.

| Task | Status | Priority | Dependencies | Module / File | Expected Result | Acceptance Criteria |
|---|---|---|---|---|---|---|
| 1.1 Rapikan struktur git `backend/` & `.env` | **PARTIAL** (`.env` BE/FE sinkron dibuat; commit pemindahan `awesome-project` menunggu review user) | **P0** | — | `backend/`, `frontend/`, `.gitignore` | Penghapusan sisa `backend/awesome-project/*` ter-commit bersih; `.env` lokal BE & FE dibuat dari template dengan `DEVICE_API_KEY` identik. | `git status` bersih pada file kode; `DEVICE_API_KEY` di BE & FE sama. |
| 1.2 Setup runtime Python 3.12 + `uv` & verifikasi dependency ML | **DONE** (`uv 0.13.10`, Python `3.12.16`, 105 paket terpasang; MediaPipe 1.2.3 memakai `tasks.vision.FaceLandmarker`, tanpa `solutions`) | **P0** | 1.1 | `backend/pyproject.toml`, `uv.lock` | Virtualenv Python 3.12 aktif, seluruh paket (`torch`, `facenet-pytorch`, `ultralytics`, `mediapipe`, `opencv-python-headless`) dapat di-import tanpa error API. | `uv run python -c "import fastapi, ultralytics, facenet_pytorch, mediapipe, cv2"` sukses exit 0; API `mediapipe` (FaceMesh vs FaceLandmarker) terkonfirmasi. |
| 1.3 Unduh model YOLOv8 & bobot FaceNet + perbaiki path loader | **DONE** (`model.pt` & `vggface2` terunduh dan lolos `GET /api/v1/health` dari root repo) | **P0** | 1.2 | `backend/scripts/download_model.py`, `backend/app/main.py`, `backend/app/core/errors.py` | `models/model.pt` tersedia; `main.py` resolve path model independen dari CWD; `generic_error_handler` mencatat `logger.exception`. | `GET /api/v1/health` mengembalikan `yolo: true` dan `facenet: true` meski server dijalankan dari root maupun `backend/`. |
| 1.4 Setup Node dependencies & validasi static FE | **PARTIAL** (`npm ci --offline` 821 paket, `tsc --noEmit` & `expo lint` lulus; `explore.tsx` belum dihapus karena bukan bug Phase 1) | **P0** | 1.1 | `frontend/package.json`, `frontend/src/app/explore.tsx` | `node_modules` terpasang; rute template `explore.tsx` dibersihkan; lint & typecheck lulus. | `npx tsc --noEmit` dan `npx expo lint` lulus dengan 0 error. |
| 1.5 Perbaiki bug existing BE (`register_face`, `try_get_admin`, crop guard, blur crop) | **DONE** (`33 passed` di `pytest`, `ruff check .` bersih) | **P0** | 1.2 | `backend/app/api/v1/employees.py`, `backend/app/core/security.py`, `backend/app/services/recognizer.py` | `register_face` menyimpan data saat `replace=false`; blur check berjalan pada crop wajah; `try_get_admin` cast `int(admin_id)`; crop kosong ditangani aman. | `pytest` existing lulus + test tambahan `replace=false` & crop edge case hijau. |
| 1.6 Perbaiki bug existing FE (`images[]`/`poses[]`, auth sync, `useScanMachine`, `formatWIB`, `PoseGuide`, `useFaceCapture`) | **DONE** (Static `tsc` + `expo lint` lulus; upload device fisik menunggu server & APK Phase 5) | **P0** | 1.4 | `frontend/src/api/employees.ts`, `api/client.ts`, `store/auth.ts`, `app/_layout.tsx`, `features/attendance/useScanMachine.ts`, `lib/time.ts`, `PoseGuide.tsx`, `useFaceCapture.ts` | Multipart mengirim `images` & `poses`; 401 menghapus state Zustand + username; `useScanMachine` selalu pakai `attendanceType` terbaru dan menampilkan `data.detail`; `formatWIB` akurat di semua timezone HP. | Upload registrasi wajah 5 pose dari FE ke BE mengembalikan HTTP 200 dengan hasil per pose. |

---

### Phase 2 — AI Pipeline (YOLOv8 + Active Liveness + FaceNet Verification)
Membangun seluruh pipeline computer vision & liveness detection sesuai parameter naskah KP.

| Task | Status | Priority | Dependencies | Module / File | Expected Result | Acceptance Criteria |
|---|---|---|---|---|---|---|
| 2.1 Video decoder & frame normalizer | **DONE** (`decode_video`, validasi tipe/ukuran/fps/durasi, portrait orientation, temp cleanup diuji di `test_video.py`) | **P0** | 1.2 | `backend/app/services/video.py` | Decode MP4 ke frame RGB + timestamp, validasi durasi ≥ 1 dtk & fps ≥ 15, hormati orientasi video, resize sisi terpanjang ke `FRAME_MAX_SIDE`. | Unit test memvalidasi video valid, video korup/terlalu pendek ditolak `VIDEO_INVALID`, orientasi portrait terjaga. |
| 2.2 MediaPipe Landmark Extractor | **DONE** (`FaceLandmarker` Tasks API CPU + thread lock dimuat di `lifespan`; `/health` melaporkan `landmarks: true`) | **P0** | 1.2 | `backend/app/services/landmarks.py`, `backend/app/main.py` | Interface `LandmarkExtractor` mengekstrak 478 landmark per frame, dimuat sekali di `lifespan` (`app.state.landmark_extractor`). | `GET /api/v1/health` menampilkan `landmarks: true`. |
| 2.3 Active Liveness Detector (EAR Blink & Yaw Turn) | **DONE** (EAR piksel & `solvePnP` yaw teruji di `test_liveness.py`; real-model static clip ditolak `LIVENESS_FAILED`) | **P0** | 2.2 | `backend/app/services/liveness.py` | Implementasi EAR (piksel, ambang `0.2`, 2–3 frame berurutan, max durasi kedip) dan estimasi yaw (`cv2.solvePnP` 6 titik + `YAW_SIGN`, ambang `25°`, urutan kiri/kanan), konsistensi landmark dalam bbox YOLO, batas waktu `5.0s`. | Unit test deret sintetis & klip nyata lulus: wajah berkedip/menoleh sesuai urutan lolos; foto statis & urutan salah ditolak `LIVENESS_FAILED`; FaceNet tidak dipanggil saat liveness gagal. |
| 2.4 Challenge Generator & In-Memory Store | **DONE** (`ChallengeStore` thread-safe, TTL 30s, single-use replay protection teruji di `test_challenge_matcher.py`) | **P0** | — | `backend/app/services/challenge.py` | Generate `challenge_id` (UUID), acak `blink` atau `turn` (`left→right` / `right→left`), dukungan `force_kind` admin, TTL 30 detik, single-use consumption. | Challenge kadaluwarsa atau dipakai ulang mengembalikan `CHALLENGE_EXPIRED`. |
| 2.5 Face Matcher & Pipeline Orchestrator | **DONE** (14-step orchestrator, consistency + Euclidean cache, benchmark CPU 150 frame 480x640 = **5.15 dtk / 29.11 fps**) | **P0** | 1.3, 2.1, 2.3, 2.4 | `backend/app/services/matcher.py`, `backend/app/services/verification.py` | Pipeline lengkap: validasi challenge → decode → YOLOv8 (`NO_FACE`/`MULTIPLE_FACES`) → landmark + liveness → pilih ≤ 3 frame frontal → FaceNet 512-d → cek konsistensi antar-frame (`FACE_INCONSISTENT`) → Euclidean matching `< threshold` (`FACE_NOT_REGISTERED`) → hapus temp file di `finally`. | Latensi klip 5 detik di CPU terukur (target ≤ 6 detik); zero file video tertinggal; semua kode reject teruji. |
| 2.6 Endpoint Dev & Script Kalibrasi Threshold | **PARTIAL** (`/dev/analyze-video` & `calibrate_liveness.py` selesai & teruji; kalibrasi empiris HP Android uji menunggu Phase 5) | **P1** | 2.3, 2.5 | `backend/app/api/v1/dev.py`, `backend/scripts/calibrate_liveness.py` | `POST /api/v1/dev/analyze-video` (aktif saat `APP_ENV=dev`) & skrip cetak distribusi EAR, yaw, jarak antar-embedding, dan FPS. | `YAW_SIGN`, `EAR_THRESHOLD`, `YAW_THRESHOLD_DEG`, dan `FACE_MATCH_THRESHOLD` terkalibrasi dengan perangkat Android target. |

---

### Phase 3 — Core Backend Business Endpoints (Attendance, Reports, Evaluation)
Menghubungkan pipeline AI dengan pencatatan absensi, riwayat, rekap, dan pencatatan uji 168 percobaan.

| Task | Status | Priority | Dependencies | Module / File | Expected Result | Acceptance Criteria |
|---|---|---|---|---|---|---|
| 3.1 Attendance Service & Endpoints | **DONE** (`attendance_service.py`, `schemas/attendance.py`, `attendance.py` selesai; 68/68 pytest + ruff lulus) | **P0** | 2.5 | `backend/app/services/attendance_service.py`, `backend/app/schemas/attendance.py`, `backend/app/api/v1/attendance.py`, `router.py` | `POST /attendance/challenge`, `POST /attendance/verify` (termasuk `dry_run`, rate limit IP non-admin), `GET /attendance/today`. Aturan 1× check-in & 1× check-out per `work_date` WIB; tolak `ALREADY_CHECKED_IN`, `ALREADY_CHECKED_OUT`, `NOT_CHECKED_IN`. | Absen masuk & pulang karyawan terdaftar tercatat di `attendance_records`; `dry_run=true` tidak menulis `attendance_records`; device key salah membalas 403 `DEVICE_KEY_INVALID`. |
| 3.2 Attendance History & Reports Endpoints | **DONE** (`report_service.py`, `schemas/reports.py`, `reports.py` selesai; rekap bulanan, detail harian, ekspor CSV aman; 86/86 pytest + ruff lulus) | **P1** | 3.1 | `backend/app/services/report_service.py`, `backend/app/schemas/reports.py`, `backend/app/api/v1/reports.py`, `backend/tests/test_reports.py` | `GET /reports/attendance`, `GET /reports/monthly`, `GET /reports/export.csv` sesuai skema `frontend/src/api/types.ts`. | Layar `reports.tsx` di FE menampilkan daftar bulanan, modal rincian harian, dan ekspor CSV berhasil dibuka. |
| 3.3 Evaluation & Trials Endpoints | **DONE** (`evaluation_service.py`, `schemas/evaluation.py`, `evaluation.py` selesai; FAR/FRR/ARR/EER + matriks 168 + CSV; 78/78 pytest + ruff lulus) | **P0** | 3.1 | `backend/app/services/evaluation_service.py`, `backend/app/schemas/evaluation.py`, `backend/app/api/v1/evaluation.py`, `backend/tests/test_evaluation.py` | `VerificationAttempt` tercatat pada setiap `verify`; `GET /evaluation/trials`, `DELETE /evaluation/trials/{id}`, `GET /evaluation/summary` (3 skenario tanpa `null`), `GET /evaluation/export.csv`. | Layar `evaluation.tsx` menampilkan percobaan, menghapus salah catat, merender `SummaryTable` tanpa crash, dan mengekspor CSV lengkap. |
| 3.4 Sinkronisasi FE Minor (Today/History & Inactive Filter) | **DONE** (`TodayAttendance[]` + kiosk `index.tsx` diselaraskan, filter `Aktif/Nonaktif/Semua` + reaktivasi karyawan, `useScanMachine` cancel race fix, WIB clock/month helpers, `3/3` FE unit test + `tsc` + `expo lint` + `87/87` pytest + [04-frontend-integration-report.md](04-frontend-integration-report.md)) | **P2** | 3.1, 3.2 | `frontend/src/api/attendance.ts`, `frontend/src/api/types.ts`, `frontend/src/app/index.tsx`, `frontend/src/app/admin/(tabs)/employees.tsx`, `frontend/src/app/admin/employees/[id].tsx`, `frontend/src/features/employees/EmployeeCard.tsx`, `frontend/src/features/attendance/useScanMachine.ts`, `frontend/src/lib/time.ts`, `frontend/src/app/admin/(tabs)/reports.tsx`, `frontend/src/app/admin/(tabs)/evaluation.tsx`, `frontend/src/app/admin/(tabs)/settings.tsx` | Kontrak `getTodayAttendance` selaras (array vs objek); karyawan nonaktif dapat difilter & diaktifkan kembali di Admin UI. | Karyawan bisa melihat status/riwayat hari ini (jika diaktifkan) dan admin bisa mengelola karyawan nonaktif. |

---

### Phase 4 — Admin Dashboard Alignment (Web vs Mobile)
*Catatan Arsitektur:* Naskah tidak mewajibkan platform web untuk Admin Dashboard, namun prompt mengindikasikan Admin Dashboard belum dibuat sebagai web terpisah. Keputusan wajib ditetapkan sebelum mengerjakan task opsional di fase ini.

| Task | Priority | Dependencies | Module / File | Expected Result | Acceptance Criteria |
|---|---|---|---|---|---|
| 4.1 Keputusan arsitektur Admin Dashboard (Mobile-only vs Web App) | **DONE** (Persyaratan resmi perusahaan beralih ke single-PC Web Workstation: `web/` React 19 + TypeScript + Vite SPA disajikan same-origin oleh FastAPI di `http://localhost:8000`; `frontend/` mobile tetap disimpan sebagai legacy) | **P1** | 3.3 | [11-web-workstation-migration-report.md](11-web-workstation-migration-report.md), [../web/01-system-architecture.md](../web/01-system-architecture.md) | Kesepakatan tertulis: memakai modul `/admin/*` yang sudah ada di aplikasi Android atau menambah aplikasi web (`admin-web/`). | Keputusan disetujui pembimbing/tim sebelum implementasi web dimulai. |
| 4.2 *(Jika Web dipilih)* Scaffold & Implementasi Web Admin Dashboard | **DONE (SOFTWARE + CHROME/EDGE E2E VERIFIED; PHYSICAL LOGITECH PENDING)** (`WEB-1`–`WEB-8`: Admin Dashboard, CRUD, 5-pose webcam, Riwayat/Laporan + jadwal `08:00`/`15:30` WIB, Evaluasi, Dark Kiosk, `HttpOnly` Kiosk session, WebM VP8 decode, `start-workstation.ps1`; 115 pytest, Ruff clean, 11 Vitest, Chrome & Edge WebM decode verified; `FACE_VERIFICATION_RELEASE_APPROVED=false` tetap aktif) | **P2 (Opsional)** | 4.1, 3.3 | `web/`, `backend/app/api/v1/workstation.py`, `backend/app/db/migrations.py`, `start-workstation.ps1`, `stop-workstation.ps1`, `docs/web/*` | Web login Admin/HRD, CRUD karyawan, upload/kelola wajah karyawan, monitoring & ekspor rekap absensi via REST API yang sama. | Seluruh fitur Admin berjalan di browser desktop menggunakan endpoint `/api/v1/*` tanpa mengubah kontrak BE. |

---

### Phase 5 — Integration, Calibration, Testing & Evaluation (168 Trials)
Verifikasi penuh sistem sesuai protokol pengujian naskah KP.

| Task | Priority | Dependencies | Module / File | Expected Result | Acceptance Criteria |
|---|---|---|---|---|---|
| 5.1 Contract Tests FE ↔ BE & Backend Suite | **P0** | 3.3 | `backend/tests/test_contract_fe.py` (baru), `test_attendance.py`, `test_liveness.py`, `test_reports.py`, `test_evaluation.py` | Validasi seluruh payload/error shape terhadap `frontend/src/api/types.ts` dan seluruh logic liveness/absensi. | `uv run pytest` dan `uv run ruff check .` lulus 100%. |
| 5.2 Build & Uji di Perangkat Android Fisik | **PARTIAL** (Samsung Galaxy A12 `SM-A125F` Android 12 API 31 & Expo Go `58.0.5` terdeteksi via ADB; fix `CameraView` `mute`/`480p`/`recordAudioAndroid:false` serta hardening reliabilitas Phase 5.2.2 [`Connection: close`, `X-Request-ID`, `VERIFY_TIMEOUT_MS = 45s`, async upload + disconnect guard, model thread locks] selesai dan lulus 93 `pytest` + probe Uvicorn live; APK build menunggu Android SDK/EAS & re-verifikasi beruntun di perangkat fisik menunggu eksekusi manusia — lihat [05-android-device-smoke-test.md](05-android-device-smoke-test.md) dan [06-liveness-reliability-report.md](06-liveness-reliability-report.md)) | **P0** | 1.6, 3.3 | `frontend/app.json`, `frontend/src/features/attendance/CameraFrame.tsx`, `frontend/src/features/attendance/useScanMachine.ts`, `frontend/src/features/attendance/scanDiagnostics.ts`, `frontend/src/api/attendance.ts`, `backend/app/api/v1/attendance.py`, `backend/app/services/verification.py`, `backend/app/services/detector.py`, `backend/app/services/recognizer.py`, `docs/audit/05-android-device-smoke-test.md`, `docs/audit/06-liveness-reliability-report.md` | Build APK / development build (`npx expo run:android` / EAS) terpasang di 1 perangkat Android fisik yang akan dipakai pengujian resmi, terhubung ke backend via LAN. | Registrasi wajah dan absen masuk/pulang real-time berjalan lancar dengan FPS ≥ 24 dan respon ≤ 6 detik. |
| 5.3 Kalibrasi Empiris & Kunci Threshold | **P0** | 2.6, 5.2 | `backend/.env`, `scripts/calibrate_liveness.py` | Nilai `YAW_SIGN`, `EAR_THRESHOLD`, `YAW_THRESHOLD_DEG`, `FACE_MATCH_THRESHOLD` dikalibrasi memakai 5–10 klip uji dari perangkat target, lalu dikunci. | Nilai ambang batas terdokumentasi beserta alasannya untuk BAB V naskah. |
| 5.4 Script Evaluasi Metrik Tambahan (mAP, Precision, Recall, F1, FPS, EER) | **P1** | 5.3 | `backend/scripts/evaluate_metrics.py` (baru) | Skrip menghitung Precision, Recall, F1, mAP50 untuk deteksi wajah YOLOv8 pada sampel beranotasi, rata-rata FPS inferensi, Accuracy, serta kurva FAR/FRR untuk menentukan EER. | Seluruh 9 metrik pada Tabel 3.1 naskah dapat dihasilkan secara terukur dan dapat direproduksi. |
| 5.5 Eksekusi Protokol Pengujian 168 Percobaan | **P0** | 5.2, 5.3, 5.4 | Mode Pengujian FE + DB `verification_attempts` | 7 karyawan terdaftar × 3 skenario (`REAL`, `PRINT` 4R/A4, `SCREEN` foto/video) × 2 cahaya (`BRIGHT`/`DIM`) × 2 jarak (`50`/`100` cm) = 168 percobaan valid tercatat. | `GET /evaluation/summary` menunjukkan 56 percobaan valid per skenario; CSV & metrik FAR/FRR/Attack Rejection Rate terekam. |
| 5.6 Black Box Testing & UAT PT Hadi Scada Inovasindo | **P1** | 5.2 | Dokumen uji Black Box & lembar UAT | Pengujian fungsional seluruh menu (login, CRUD, registrasi wajah, masuk/pulang, tolak spoof, rekap) + UAT oleh pihak perusahaan (Admin & karyawan). | Seluruh skenario Black Box pass; lembar UAT ditandatangani/disetujui pengguna. |
| 5.7 Sinkronisasi Akhir Naskah KP | **P1** | 5.5, 5.6 | `DRAFT KP 13 FULL.docx` | Penyesuaian BAB III–V dengan arsitektur aktual (SQLite/FastAPI, klip video 5 dtk, MediaPipe landmark, FaceNet 512-d, hasil kalibrasi & 168 percobaan). | Tidak ada kontradiksi antara naskah KP dan kode/hasil pengujian. |

---

## 2. Testing Strategy

1. **Automated Unit & API Tests (Backend):**
   - Pertahankan mock model untuk CI cepat pada endpoint CRUD/auth/reports/evaluation.
   - Tambahkan unit test deterministik (tanpa kamera) untuk `liveness.py` (deret EAR kedip valid, kedip terlalu lama, tanpa kedip, wajah hilang; deret yaw kiri→kanan, kanan→kiri, sudut < 25°), `video.py` (clip sintetis OpenCV), dan `matcher.py`.
   - Tambahkan `test_contract_fe.py` yang memverifikasi tipe field JSON identik dengan `frontend/src/api/types.ts` (termasuk `detail: string` pada 422/500, `position: string`, `updated_at: string`, 3 skenario summary tanpa `null`).
2. **Static & Build Checks (Frontend):**
   - Jalankan `npx tsc --noEmit` dan `npx expo lint` setiap perubahan.
   - Uji build native Android (`npx expo run:android` / EAS dev build) karena `expo-camera` video recording dan permissions (`CAMERA`, `usesCleartextTraffic`) tidak dapat diwakili secara akurat oleh emulator atau web preview.
3. **Protokol Pengujian 168 Percobaan & Metrik Tabel 3.1:**
   - **Data Logging:** Setiap `POST /attendance/verify` saat Mode Pengujian menyimpan `metrics_json` berisi `fps`, `frames_total`, `frames_with_face`, `ear_min`, `ear_max`, `yaw_min`, `yaw_max`, `yolo_ms`, `mediapipe_ms`, `facenet_ms`, `match_distance`, serta `is_valid_trial`.
   - **Metrik Biometrik & Liveness (`evaluation_service.py` + `evaluate_metrics.py`):** FAR, FRR, Attack Rejection Rate, Accuracy, dan EER (sweep `FACE_MATCH_THRESHOLD` pada vektor jarak hasil uji).
   - **Metrik Deteksi YOLOv8:** Precision, Recall, F1-Score, mAP50, dan FPS diukur melalui skrip evaluasi terpisah terhadap frame beranotasi bounding box wajah agar tabel metrik Bab III/V naskah terpenuhi berbasis data nyata.
4. **Black Box & UAT:**
   - Black Box: Equivalence partitioning (input valid/kosong/duplikat/video korup/foto blur/wajah tak terdaftar/spoof cetak/spoof layar) & boundary value (durasi < 1 dtk vs 5 dtk, ukuran video > 15 MB, jarak 50/100 cm).
   - UAT: Pengujian langsung skenario Admin/HRD (Ibu Lina) dan Karyawan (7 orang) di PT Hadi Scada Inovasindo.

---

## 3. Definition of Done (DoD) — 100% Project Completion

Proyek dinyatakan selesai **100%** apabila seluruh kriteria berikut terpenuhi dan terverifikasi:
1. Seluruh modul backend (`attendance`, `reports`, `evaluation`, `liveness`, `landmarks`, `video`, `verification`) terimplementasi, dan `GET /health` melaporkan `yolo: true`, `landmarks: true`, `facenet: true`.
2. Seluruh tes otomatis backend (`pytest`), linter (`ruff check .`), typecheck FE (`tsc --noEmit`), dan lint FE (`expo lint`) lulus tanpa error.
3. Aplikasi Android terpasang di perangkat uji fisik dan terhubung ke backend:
   - Admin dapat login, CRUD karyawan, mendaftarkan 5 pose wajah, memantau rekap bulanan/harian, dan mengekspor CSV.
   - Karyawan terdaftar dengan wajah asli dan gerakan challenge yang sesuai berhasil absen masuk (1×/hari) dan pulang (1×/hari) dalam ≤ 6 detik setelah rekaman selesai.
   - Wajah palsu (foto cetak 4R/A4, tayangan layar foto/video) ditolak dengan pesan peringatan liveness, dan wajah tidak terdaftar ditolak dengan `FACE_NOT_REGISTERED`.
4. Seluruh 168 percobaan pengujian resmi (3 skenario × 56 percobaan valid) selesai dijalankan pada 1 perangkat Android yang sama dengan threshold terkunci, menghasilkan metrik lengkap (Precision, Recall, F1, mAP, FPS, Accuracy, FAR, FRR, EER).
5. Black Box Testing dan UAT terdokumentasi, serta `DRAFT KP 13 FULL.docx` telah disinkronkan dengan implementasi dan hasil pengujian aktual.

