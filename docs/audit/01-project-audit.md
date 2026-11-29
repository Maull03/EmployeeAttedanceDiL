# 01 — Project Audit Report

**Project:** Aplikasi Absensi Karyawan Berbasis Face Recognition Menggunakan Algoritma YOLOv8 dan Liveness Detection  
**Instansi:** PT Hadi Scada Inovasindo (7 karyawan)  
**Repository:** `d:\Coding\Project KP\EmployeeAttedanceDiL`  
**Sumber Kebenaran:** `DRAFT KP 13 FULL.docx`, kode aktual `backend/` dan `frontend/`, serta spesifikasi internal `backend/project_BE.md` dan `frontend/project_FE.md`.

---

## 1. Repository Overview & Kondisi Lokal

- **Struktur Monorepo:**
  - `backend/` — Layanan REST API Python FastAPI + ML pipeline.
  - `frontend/` — Aplikasi mobile React Native (Expo SDK 58, `expo-router`, TypeScript strict).
  - `DRAFT KP 13 FULL.docx` — Naskah laporan KP Kelompok 13.
- **Status Git (`git status`):**
  - Commit terakhir: `c9e3d73 feat: initial monorepo push (frontend + backend fase 0-2, without .env)`.
  - Working tree **kotor (belum di-commit)**: seluruh file yang terlacak di `backend/awesome-project/*` berstatus `deleted` (unstaged), dan salinan hasil pemindahan berada sebagai `untracked` di `backend/*`.
- **Kesiapan Environment Lokal:**
  - `backend/.venv` belum ada; `uv` tidak ditemukan di PATH; Python sistem `3.13.9` (sedangkan `backend/pyproject.toml` mensyaratkan `>=3.12` dan `backend/project_BE.md` menyarankan `3.11/3.12` demi kompatibilitas ML library).
  - `backend/.env` dan `frontend/.env` belum ada (hanya tersedia `backend/.env.example`).
  - `backend/models/model.pt` (bobot YOLOv8) dan `backend/data/app.db` belum ada.
  - `frontend/node_modules` belum terpasang.
  - **Konsekuensi Verifikasi:** `pytest`, `ruff check`, `tsc --noEmit`, `expo lint`, dan startup server **belum dapat dijalankan** tanpa instalasi dependency (dilarang pada fase audit). Seluruh temuan berasal dari inspeksi statis kode, lockfile, dan konfigurasi.

---

## 2. Arsitektur Aktual vs Desain Naskah

| Komponen | Naskah (`DRAFT KP 13 FULL.docx`) | Implementasi Aktual di Repository | Status |
|---|---|---|---|
| **Mobile App** | Android (React Native) | React Native + Expo (`expo-router`) dengan Mode Kiosk + Mode Admin tertanam | PARTIAL (UI lengkap, integrasi parsial) |
| **Backend API** | FastAPI | FastAPI + Uvicorn (baru Fase 0–2: Health, Auth, Employees, Face Reg) | PARTIAL |
| **Database & Auth** | Firebase Auth + Realtime Database (§3.3.8) | SQLite + SQLAlchemy 2.x + JWT (`pyjwt`) + `bcrypt` + `X-Device-Key` | DIVERGENT (Firebase tidak digunakan sama sekali) |
| **Face Detection** | YOLOv8 (pretrained WIDER FACE / Roboflow) | `ultralytics` + `arnabdhar/YOLOv8-Face-Detection` (`model.pt` belum diunduh) | PARTIAL (wrapper ada, bobot & runtime unverified) |
| **Liveness Detection** | Aktif (kedip EAR < 0.2 2–3 frame, toleh ≈ 25°, jendela 5 dtk) | Rencana MediaPipe Face Mesh + `solvePnP` pada klip video 5 dtk, **kode service belum ada** | MISSING |
| **Face Recognition** | FaceNet embedding **128-d**, Euclidean distance | `facenet-pytorch` `InceptionResnetV1(vggface2)` embedding **512-d** L2-norm + Euclidean | PARTIAL / DIVERGENT dimensi |
| **Admin Dashboard** | Pengelolaan karyawan, registrasi wajah, rekap absensi | **Tidak ada web dashboard terpisah**; fitur Admin dibangun di `frontend/src/app/admin/*` | PARTIAL (mobile-only UI, backend sebagian missing) |

---

## 3. Audit per Modul

### 3.1 Backend (`backend/`)

#### Sudah Diimplementasikan (Kode Tersedia, Runtime Unverified)
- **Konfigurasi & Lifecycle:** `app/core/config.py` (`Settings` via `pydantic-settings`), `app/main.py` (`create_app`, CORS, `lifespan` untuk `Base.metadata.create_all`, load YOLO, load FaceNet, warmup `EmbeddingCache`).
- **Error Handling:** `app/core/errors.py` mendefinisikan `AppError` dan meng-override `RequestValidationError` (422) serta `Exception` (500) ke format `{"detail": str, "code": str}` agar konsisten dengan frontend.
- **Security:** `app/core/security.py` mengimplementasikan `hash_password`/`verify_password` (`bcrypt`), JWT HS256 (`create_access_token`, `decode_token`), `require_admin`, `require_device_key` (mengembalikan 403 `DEVICE_KEY_INVALID`), dan `try_get_admin`.
- **Database Models:** `app/db/models.py` mendefinisikan seluruh 5 tabel (`admins`, `employees`, `face_embeddings`, `attendance_records`, `verification_attempts`) beserta `UniqueConstraint("employee_id", "work_date")` dan tipe kolom `LargeBinary(2048)` (512 × float32).
- **Endpoints Tersedia (`app/api/v1/`):**
  - `health.py`: `GET /api/v1/health` (status model `yolo`, `landmarks`, `facenet` + jumlah karyawan berwajah terdaftar).
  - `auth.py`: `POST /api/v1/auth/login`, `GET /api/v1/auth/me`.
  - `employees.py`: `GET/POST /api/v1/employees`, `GET/PATCH/DELETE /api/v1/employees/{id}` (soft delete), `POST/GET/DELETE /api/v1/employees/{id}/face`.
- **AI Services Tersedia (`app/services/`):**
  - `detector.py`: `FaceDetector` (wrapper `ultralytics.YOLO`), mengembalikan `FaceBox` terurut luas menurun.
  - `recognizer.py`: `FaceRecognizer` (`InceptionResnetV1(pretrained="vggface2")`), `preprocess_face` (crop + margin, resize 160×160 PIL bilinear, `(x-127.5)/128`), `get_embedding` (L2-normalized 512-d).
  - `embedding_cache.py`: `EmbeddingCache` (matriks numpy `(N, 512)` in-memory untuk karyawan `is_active=True`, `find_best_match` via `np.linalg.norm`).
- **Scripts:** `scripts/create_admin.py`, `scripts/download_model.py`.

#### Belum Diimplementasikan (`MISSING`)
- **Router (`app/api/v1/`):** `attendance.py` (`/attendance/challenge`, `/verify`, `/today`), `reports.py` (`/reports/attendance`, `/monthly`, `/export.csv`), `evaluation.py` (`/evaluation/trials`, `DELETE /evaluation/trials/{id}`, `/summary`, `/export.csv`), `dev.py` (`/dev/analyze-video`).
- **Services (`app/services/`):** `video.py`, `landmarks.py`, `liveness.py`, `challenge.py`, `matcher.py`, `verification.py`, `attendance_service.py`, `report_service.py`, `evaluation_service.py`.
- **Scripts & Tests:** `scripts/calibrate_liveness.py`, `tests/test_contract_fe.py`, serta seluruh test untuk attendance, liveness, reports, dan evaluation.

### 3.2 AI & Computer Vision Pipeline

| Tahap Pipeline | Status | Bukti Kode | Catatan Audit |
|---|---|---|---|
| 1. Camera Capture | PARTIAL | `frontend/src/features/attendance/useScanMachine.ts`, `CameraFrame.tsx` | Merekam video `recordAsync` (target 5 dtk). `videoQuality: '480p'` memakai `@ts-expect-error` di `recordAsync`, bukan prop `CameraView`. |
| 2. YOLOv8 Face Detection | UNVERIFIED | `backend/app/services/detector.py`, `scripts/download_model.py` | Tidak ada mock di production code, namun `models/model.pt` belum ada lokal dan `tests/test_face.py` memakai `MagicMock`. |
| 3. Face Cropping & Preprocessing | PARTIAL | `backend/app/services/recognizer.py` (`preprocess_face`) | Dipakai di registrasi wajah; belum ada consumer di verification pipeline. |
| 4. Active Liveness Detection | MISSING | — | `mediapipe` ada di `pyproject.toml`, namun `landmarks.py`, `liveness.py`, `challenge.py`, dan `video.py` belum dibuat. `app.state.landmark_extractor` selalu `None` (`main.py:27`). |
| 5. FaceNet Embedding | UNVERIFIED | `backend/app/services/recognizer.py` | Memakai `InceptionResnetV1(pretrained="vggface2")` (512-d). Belum diverifikasi tanpa download bobot & runtime Python 3.13. |
| 6. Euclidean Matching & Threshold | PARTIAL | `backend/app/services/embedding_cache.py` (`find_best_match`) | Rumus `np.linalg.norm(self._matrix - query, axis=1)` dan cek `< threshold` tersedia, belum dipanggil oleh endpoint absensi maupun dikalibrasi. |
| 7. Attendance Recording | MISSING | `backend/app/db/models.py` (`AttendanceRecord`) | Tabel sudah ada, logic check-in/check-out (`attendance_service.py`) belum ada. |

### 3.3 Mobile Frontend (`frontend/`)

- **Rute & Layar (`src/app/`):**
  - `index.tsx` — Kiosk utama: jam WIB real-time, toggle Masuk/Pulang (`useAttendanceTypeStore`), status server (`GET /health`), banner Mode Pengujian, tombol `Mulai Pindai`, tautan Admin.
  - `scan.tsx` + `features/attendance/*` — State machine `idle → requestingChallenge → preparing → recording → uploading → result`, instruksi font besar (34px), countdown, `ResultView` hijau/merah.
  - `admin/login.tsx` & `admin/_layout.tsx` — Login form (`react-hook-form` + `zod`), token guard.
  - `admin/(tabs)/employees.tsx`, `admin/employees/new.tsx`, `admin/employees/[id].tsx` — List, search, create, edit, soft-delete karyawan.
  - `admin/employees/[id]/register-face.tsx` + `features/registration/*` — Panduan 5 pose, `takePictureAsync`, thumbnail, retake, upload multipart, hapus data wajah.
  - `admin/(tabs)/reports.tsx` + `features/reports/*` — Pemilih bulan, ringkasan bulanan, modal harian, ekspor CSV via `expo-file-system` + `expo-sharing`.
  - `admin/(tabs)/evaluation.tsx` + `features/evaluation/*` — Saklar Mode Pengujian (`dry_run`), konfigurasi skenario/varian/pencahayaan/jarak/`force_kind`/subjek, daftar percobaan, hapus percobaan, ringkasan FAR/FRR, ekspor CSV.
  - `admin/(tabs)/settings.tsx` — Edit URL server & Device Key (SecureStore), tes koneksi `/health`, logout.
  - `explore.tsx` — Sisa template Expo yang masih aktif sebagai route.

### 3.4 Admin Dashboard

- Tidak ada proyek web dashboard terpisah dalam monorepo.
- Seluruh kebutuhan Admin/HRD (login, kelola karyawan, registrasi wajah, rekap absensi, evaluasi) sudah diimplementasikan sebagai sub-modul `/admin/*` di dalam aplikasi React Native Expo.
- **Keputusan Desain:** Apakah modul `/admin/*` di aplikasi mobile sudah diterima sebagai Admin Dashboard final atau tetap perlu dibangun dashboard web terpisah (mis. untuk HRD di desktop) perlu disepakati dengan pembimbing/instansi sebelum Phase 4.

---

## 4. Temuan Kualitas Kode & Integrasi (Evidence-Based)

| ID | Severity | Lokasi File & Simbol | Bukti / Masalah | Dampak | Rekomendasi |
|---|---|---|---|---|---|
| **F-01** | **CRITICAL** | `frontend/src/api/employees.ts:63,68` (`registerFace`) vs `backend/app/api/v1/employees.py:212-213` | FE mengirim field `images[]` dan `poses[]`; FastAPI mengharapkan `images` dan `poses`. | Registrasi wajah selalu gagal HTTP 422 `VALIDATION_ERROR`. | Ubah nama field di FE menjadi `'images'` dan `'poses'` (atau dukung alias di BE jika FE dikunci). |
| **F-02** | **CRITICAL** | `backend/app/api/v1/router.py` | Router `attendance`, `reports`, `evaluation`, `dev` belum ada. | Seluruh alur absensi, rekap, dan evaluasi di FE mendapat 404. | Implementasikan 4 router beserta service-nya sesuai kontrak. |
| **F-03** | **CRITICAL** | `frontend/src/features/attendance/useScanMachine.ts:237-243` | `catch` hanya membaca `data.reason`; error HTTP 401/403/413/415/422/429/500 hanya punya `{detail, code}`, sehingga tampil pesan *"Gagal terhubung ke server. Periksa jaringan."* | Diagnosis gagal absen (mis. `DEVICE_KEY_INVALID`, `VIDEO_TOO_LARGE`) menyesatkan pengguna. | Fallback ke `data.detail` sebelum pesan jaringan; BE opsional sertakan `reason` pada error `/attendance/*`. |
| **F-04** | **HIGH** | `frontend/src/api/attendance.ts:60` & `types.ts:141-145` vs `backend/project_BE.md:418` | FE mengetik `GET /attendance/today` sebagai objek tunggal `TodayAttendance` (dan belum dipakai di `index.tsx`); `project_BE.md` berasumsi array. | Akan memicu runtime mismatch jika diaktifkan. | Sinkronkan kontrak `GET /attendance/today` sebelum dipakai di UI. |
| **F-05** | **HIGH** | `frontend/src/features/attendance/useScanMachine.ts:44,58,118,264` | `start` mendeklarasikan parameter opsional `type?` di interface tetapi tidak menerimanya; `state.attendanceType` disalin sekali saat init `useState`. | Perubahan toggle Masuk/Pulang tidak terbaca jika hook tetap mounted. | Baca `attendanceType` terbaru (atau dari store/argumen `start`). |
| **F-06** | **HIGH** | `frontend/src/api/client.ts:57-59`, `src/app/_layout.tsx:44-48`, `src/app/admin/_layout.tsx` | Interceptor 401 menghapus `auth_token` di SecureStore tetapi tidak memanggil `useAuthStore.getState().clearToken()` maupun menghapus `auth_username`. `_layout.tsx` hanya restore session jika `token && username` ada. | UI Admin tetap mengira sudah login di memori meski token sudah invalid/kedaluwarsa. | Sinkronkan interceptor 401 dengan Zustand `clearToken()` dan bersihkan `auth_username`. |
| **F-07** | **HIGH** | `backend/app/api/v1/employees.py:274-286` (`register_face`) | Penyimpanan `FaceEmbedding` berada di dalam `if registered and do_replace:`. | Jika `replace=false` dikirim, tidak ada embedding baru yang disimpan ke DB meski `registered=true`. | Pisahkan `if registered:` dari `if do_replace: delete...`. |
| **F-08** | **HIGH** | `backend/app/core/security.py:104` (`try_get_admin`) | `db.get(Admin, admin_id)` mengirim `str` (berbeda dengan `require_admin` yang memakai `int(admin_id)`). | Potensi gagal lookup admin pada SQLAlchemy atau tipe ID ketat. | Konversi `int(admin_id)` dengan penanganan error. |
| **F-09** | **MEDIUM** | `backend/app/api/v1/employees.py:190-195` (`_validate_image`) | Laplacian variance dicek pada frame penuh sebelum deteksi wajah, bukan pada crop wajah. | Background bokeh/halus dapat memicu `IMAGE_BLURRY` palsu meski wajah tajam. | Evaluasi ketajaman pada crop area bounding box wajah. |
| **F-10** | **MEDIUM** | `backend/app/services/recognizer.py:54-59` & `employees.py:263` | Jika crop bounding box kosong (`x1c>=x2c` / `y1c>=y2c`), `Image.fromarray` gagal dan `except Exception` memetakannya menjadi `NO_FACE`. | Error misleading dan tidak terlog. | Validasi ukuran crop > 0 dan log exception. |
| **F-11** | **MEDIUM** | `backend/app/main.py:31` & `backend/app/core/errors.py:49-53` | Path `Path("models") / settings.YOLO_FILENAME` bergantung pada CWD; `generic_error_handler` tidak mencatat stack trace. | Server yang dijalankan dari root repo gagal memuat `model.pt`; 500 error sulit dilacak. | Resolve model path relatif terhadap `PROJECT_ROOT` / config dan tambahkan `logger.exception`. |
| **F-12** | **MEDIUM** | `frontend/src/lib/time.ts:10-23` (`formatWIB`) | Menambah `getTimezoneOffset()` + 7 jam setelah `parseISO` menghasilkan waktu salah bila timezone perangkat bukan UTC+0. | Jam tampil di `ResultView` bisa meleset di perangkat Android dengan zona WIB/WITA/WIT. | Format langsung berbasis epoch UTC + 7 jam (`getUTCHours`, dst.) atau helper konsisten seperti `index.tsx:29`. |
| **F-13** | **MEDIUM** | `frontend/src/features/registration/PoseGuide.tsx:18,33` & `useFaceCapture.ts:81-84` | `onSelectPose` tidak terhubung ke elemen sentuh di `PoseGuide`; blok cleanup foto retake masih kosong; file temp tertinggal jika user back tanpa `handleDone`. | Ketuk ikon pose tidak berpindah pose; foto wajah sementara tersisa di cache perangkat. | Hubungkan `TouchableOpacity` ke `onSelectPose` dan hapus URI lama saat retake/unmount. |
| **F-14** | **MEDIUM** | `frontend/src/app/admin/employees/[id].tsx`, `employees.tsx` | `employees.tsx` hanya memfilter `active=true`; `[id].tsx` tidak mengirim `employee_code` saat update dan tidak punya tombol reaktivasi karyawan nonaktif. | Karyawan yang dinonaktifkan tidak bisa dilihat atau diaktifkan kembali lewat UI. | Tambahkan filter status aktif/nonaktif dan aksi aktifkan kembali. |
| **F-15** | **LOW** | `frontend/src/lib/env.ts:5` vs `backend/.env.example:8` | Default fallback device key FE (`changeme-device-key`) berbeda dari BE (`change-me-device-key`). | Setup awal tanpa `.env` langsung ditolak 403 `DEVICE_KEY_INVALID`. | Wajibkan konfigurasi `.env` dan samakan contoh default. |
| **F-16** | **LOW** | Dead/Unused Files (`frontend/`) | `src/app/explore.tsx` (starter Expo), `src/components/{Button,Card,ErrorState,Loading,TextField}.tsx`, `src/lib/errors.ts`, `src/constants/messages.ts` (`UI`), `app-tabs*.tsx`, `animated-icon*.tsx`, `web-badge.tsx`, `themed-*.tsx`. | Menambah ukuran bundle, duplikasi styling inline, dan menyisakan rute `explore` yang tidak relevan. | Bersihkan rute template dan konsolidasikan komponen bersama saat fase stabilisasi. |
| **F-17** | **LOW** | `backend/tests/test_errors.py:33-38` | `test_device_key_wrong_returns_403` hanya berisi `pass`. | Celah coverage untuk skenario 403 `DEVICE_KEY_INVALID`. | Lengkapi test setelah router `/attendance/*` dibuat. |

---

## 5. Technical Risks

1. **Kompatibilitas Dependency Python 3.13 & ML Stack (`backend/uv.lock`):** Host menjalankan Python 3.13.9, sementara `facenet-pytorch 2.5.3` + `torch 2.15.0` + `numpy 2.5.5` + `pillow 13.0.0` + `mediapipe 1.2.3` belum teruji berjalan bersama. Khususnya `mediapipe >= 1.x` mengubah/menghapus API legacy `mp.solutions.face_mesh` ke Tasks API (`FaceLandmarker` yang memerlukan file model `.task`).
2. **Performa CPU & Latensi End-to-End:** Memproses klip video 5 dtk (≈150 frame) dengan YOLOv8 + MediaPipe + FaceNet di CPU harus selesai ≤ 4–6 detik (timeout client 30 detik). Tanpa benchmark nyata, `YOLO_IMGSZ`, `YOLO_STRIDE`, dan `FRAME_MAX_SIDE` berisiko menyebabkan timeout.
3. **Kualitas Video & Mirroring `expo-camera`:** `recordAsync` di Android bisa mengabaikan `videoQuality` dan melakukan mirroring kamera depan berbeda antar perangkat (`YAW_SIGN` wajib dikalibrasi per perangkat uji).
4. **Ketiadaan Test Harness Metrik Naskah (mAP, Precision, Recall, EER):** Backend hanya merencanakan FAR/FRR/Attack Rejection Rate, belum ada pipeline/skrip evaluasi deteksi objek (mAP, Precision, Recall, F1, FPS) maupun kurva threshold EER.
5. **Privasi & Keamanan Dasar:** `X-Device-Key` bersifat statis; karyawan tidak memiliki autentikasi personal; token admin disimpan di perangkat kiosk jika admin lupa logout setelah Mode Pengujian.

---

## 6. Estimasi Penyelesaian Project (Terverifikasi)

Estimasi dihitung berbobot berdasarkan kebutuhan fungsional naskah KP (bukan jumlah file). Klaim awal ~40% **lebih tinggi** dari kondisi terverifikasi karena seluruh pipeline liveness, verifikasi absensi, rekap, evaluasi, serta environment runtime/model belum ada.

| Area | Bobot | Skor Aktual | Kontribusi | Dasar Penilaian |
|---|---|---|---|---|
| **Mobile Application (`frontend/`)** | 20% | **65%** | 13,0% | Seluruh layar Kiosk, Scan, Admin, Registrasi Wajah, Rekap, Evaluasi UI sudah ada (~85% UI), namun belum teruji runtime (`node_modules` kosong) dan terdapat bug integrasi kritis (`images[]`, error handler, stale state, `formatWIB`). |
| **Backend (`backend/`)** | 25% | **32%** | 8,0% | Pondasi config, DB schema 5 tabel, error handler, Auth, Employee CRUD, Face Reg selesai (3 dari 7 domain API); seluruh endpoint Attendance, Reports, Evaluation, Dev, dan rate limiting belum ada. |
| **AI Pipeline (YOLO + Liveness + FaceNet)** | 25% | **20%** | 5,0% | Wrapper `FaceDetector`, `FaceRecognizer`, `EmbeddingCache` ada namun belum terverifikasi dengan bobot asli (`model.pt` kosong, test pakai mock). Seluruh modul video decode, MediaPipe landmarks, EAR/yaw liveness, dan verification orchestrator 0%. |
| **Admin Dashboard** | 10% | **35%** | 3,5% | Web dashboard terpisah = 0%; Admin panel di mobile UI sudah ~85% selesai, namun backend Reports & Evaluation belum ada (~35% end-to-end). |
| **Integration** | 10% | **15%** | 1,5% | Hanya Auth & Employee CRUD yang cocok secara kontrak; FaceReg terblokir bug `images[]`; modul inti absensi/rekap/evaluasi belum bisa terhubung; `.env` belum dikonfigurasi. |
| **Testing & Evaluation Readiness** | 10% | **15%** | 1,5% | Tersedia 4 berkas unit/API test backend (dengan mock, belum pernah dijalankan di lingkungan lokal ini) dan UI evaluasi di FE; test FE 0%, Black Box/UAT 0%, metrik mAP/FPS/EER belum siap. |
| **TOTAL OVERALL COMPLETION** | **100%** | — | **32,5% (~33%)** | — |

### Daftar Fitur yang Tampak Selesai di UI tetapi Masih Terputus / Unverified
- **Absensi Masuk & Pulang (`scan.tsx`, `useScanMachine.ts`):** UI & state machine lengkap, tetapi `POST /attendance/challenge` dan `POST /attendance/verify` belum ada di backend.
- **Registrasi Wajah 5 Pose (`register-face.tsx`):** UI dan endpoint backend sama-sama ada, tetapi terputus oleh mismatch field `images[]`/`poses[]` vs `images`/`poses` serta ketiadaan `model.pt`.
- **Rekap Kehadiran & Ekspor CSV (`reports.tsx`):** UI lengkap, tetapi `/reports/*` belum ada di backend.
- **Mode Pengujian & Ringkasan FAR/FRR (`evaluation.tsx`):** UI & store lengkap, tetapi `/evaluation/*` dan `dry_run` verification belum ada di backend.
- **Koneksi Server & Status Model (`index.tsx`, `settings.tsx`):** Memanggil `/health`, namun belum pernah dijalankan dengan server aktif.

