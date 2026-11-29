# 02 — Requirements Traceability Matrix & Discrepancy Analysis

**Sumber Kebutuhan:** `DRAFT KP 13 FULL.docx` (BAB I, III, IV) dan `USER_REQUEST`.  
**Definisi Status:**
- `DONE` — Terimplementasi penuh dan terverifikasi berjalan.
- `PARTIAL` — Sebagian kode/UI/endpoint ada, tetapi belum lengkap atau belum terhubung end-to-end.
- `MOCK` — Baru simulasi/hardcoded/hanya diuji dengan mock.
- `BROKEN` — Ada di kedua sisi atau memiliki bug logika yang dipastikan gagal saat dijalankan.
- `MISSING` — Belum diimplementasikan sama sekali.
- `UNVERIFIED` — Implementasi tersedia tetapi belum dapat dibuktikan berjalan karena ketiadaan runtime/bobot/dependency.

---

## 1. Requirements Traceability Matrix

| No | Requirement | Platform / Module | Status | Evidence | Gap | Priority |
|---|---|---|---|---|---|---|
| 1 | **Authentication (Admin)** | Backend `auth.py`, `security.py`; Frontend `admin/login.tsx`, `store/auth.ts`, `api/client.ts` | **PARTIAL** | `POST /auth/login`, `GET /auth/me`, JWT + bcrypt, `tests/test_auth.py` ada; UI login ada. | Interceptor 401 di `client.ts:57` tidak membersihkan Zustand `useAuthStore`; `node_modules`/`.venv` belum terpasang sehingga eksekusi lokal unverified. | P0 |
| 2 | **Authentication / Akses Karyawan & Kiosk** | Frontend `app/index.tsx`; Backend `security.py` | **PARTIAL** | Kiosk absensi memakai `X-Device-Key` (`require_device_key` di `security.py:79`); karyawan tidak punya akun login (keputusan `project_BE.md` D3). | Jika naskah menuntut karyawan login/melihat riwayat pribadi di HP masing-masing, belum ada akun karyawan maupun endpoint riwayat per karyawan. | P1 |
| 3 | **Employee Management (CRUD)** | Backend `api/v1/employees.py`, `models.py`; Frontend `employees.tsx`, `new.tsx`, `[id].tsx` | **PARTIAL** | `GET/POST/PATCH/DELETE /employees` dan UI mobile CRUD + soft-delete tersedia (`tests/test_employees.py` ada). | UI hanya menampilkan `active=true` (`employees.tsx:23`); tidak ada UI untuk reaktivasi karyawan nonaktif atau edit `employee_code`. | P1 |
| 4 | **Face Registration (Capture, Embedding, Storage)** | Backend `employees.py:208-323`; Frontend `register-face.tsx`, `useFaceCapture.ts`, `api/employees.ts` | **BROKEN** | Endpoint `POST/GET/DELETE /employees/{id}/face` dan UI 5-pose ada. | Bug kritis: FE mengirim `images[]`/`poses[]`, BE mengharapkan `images`/`poses` -> selalu 422. Bug BE: `if registered and do_replace:` mengabaikan simpan bila `replace=false`. Belum ada `model.pt`. | P0 |
| 5 | **YOLOv8 Face Detection** | Backend `services/detector.py`, `scripts/download_model.py` | **UNVERIFIED** | `FaceDetector` memanggil `ultralytics.YOLO.predict()`. | `models/model.pt` belum diunduh; test (`test_face.py`) memakai `MagicMock`; belum terintegrasi ke pipeline video absensi. | P0 |
| 6 | **Active Liveness Detection (EAR Blink & Head Turn 25°, 5 dtk)** | Backend (direncanakan di `landmarks.py`, `liveness.py`, `challenge.py`) | **MISSING** | Hanya ada parameter config di `config.py:34-44` dan spec di `project_BE.md §6`. | Belum ada kode MediaPipe Face Mesh (`app.state.landmark_extractor = None`), perhitungan EAR (0.2 / 2–3 frame), estimasi yaw (`solvePnP` 25°), generator challenge, maupun proteksi foto cetak/layar. | P0 |
| 7 | **FaceNet Embedding Extraction** | Backend `services/recognizer.py` | **UNVERIFIED** | `InceptionResnetV1(pretrained="vggface2")` menghasilkan vektor 512-d L2-normalized. | Bobot `vggface2` belum diverifikasi terunduh; belum diuji runtime Python 3.13/3.12; dimensi 512-d berbeda dari klaim 128-d di naskah §3.3.4. | P0 |
| 8 | **Face Matching (Euclidean & Threshold)** | Backend `services/embedding_cache.py` | **PARTIAL** | `EmbeddingCache.find_best_match` menghitung `np.linalg.norm` dan membandingkan `< threshold` (default `1.0`). | Belum terhubung ke alur verifikasi absensi; threshold `1.0` belum dikalibrasi; pengecekan konsistensi identitas antar-frame belum dibuat. | P0 |
| 9 | **Absensi Masuk (Check-in)** | Frontend `index.tsx`, `scan.tsx`, `useScanMachine.ts`; Backend (missing) | **PARTIAL** | UI Kiosk, state machine scan, `ResultView`, dan tabel DB `attendance_records` tersedia. | Endpoint `POST /attendance/challenge`, `POST /attendance/verify`, `video.py`, `verification.py`, `attendance_service.py` belum ada (`MISSING`). | P0 |
| 10 | **Absensi Pulang (Check-out)** | Frontend `index.tsx`, `scan.tsx`; Backend (missing) | **PARTIAL** | Toggle `check_out` dan UI hasil tersedia di FE; kolom `check_out_at` ada di DB. | Logika bisnis `NOT_CHECKED_IN` / `ALREADY_CHECKED_OUT` dan endpoint verify belum ada (`MISSING`). | P0 |
| 11 | **Penampilan Hasil Absensi Diterima/Ditolak** | Frontend `ResultView.tsx`, `useScanMachine.ts`, `constants/messages.ts` | **PARTIAL** | Layar hijau/merah + pemetaan `REASON_MESSAGES` sudah dibuat. | `useScanMachine.ts:237` gagal menampilkan `data.detail` untuk HTTP error non-2xx tanpa `reason`; belum bisa diuji tanpa BE. | P1 |
| 12 | **Riwayat / Rekapitulasi Kehadiran** | Frontend `admin/(tabs)/reports.tsx`, `MonthlyList.tsx`; Backend (missing) | **PARTIAL** | UI Admin rekap bulanan, detail harian, dan ekspor CSV sudah dibuat; `api/attendance.ts` punya `getTodayAttendance`. | Router `reports.py` dan `/attendance/today` belum ada di BE; karyawan non-admin tidak punya tampilan riwayat absensi pribadi. | P1 |
| 13 | **Admin / HRD Dashboard** | Frontend `src/app/admin/*` (mobile); Web Dashboard (missing) | **PARTIAL** | Modul Admin lengkap tersedia di app mobile (login, karyawan, wajah, rekap, evaluasi, settings). | Web Admin Dashboard terpisah belum ada (`0%`); fitur rekap & evaluasi di BE belum ada; perlu kesepakatan final apakah Admin cukup di mobile atau wajib web. | P1 |
| 14 | **Data Persistence** | Backend `db/models.py`, `db/session.py` | **PARTIAL** | Skema SQLite 5 tabel + constraint + relasi sudah didefinisikan dan diuji in-memory (`conftest.py`). | Tidak ada migrasi Alembic (`create_all` saja); `data/app.db` belum terbentuk; tabel `attendance_records` dan `verification_attempts` belum punya kode write/read. | P0 |
| 15 | **API Integration (FE ↔ BE)** | Frontend `src/api/*`; Backend `app/api/v1/*` | **BROKEN** | `health`, `auth`, dan `employees` CRUD terdefinisi di kedua sisi. | `registerFace` gagal karena `images[]`/`poses[]`; `attendance`, `reports`, `evaluation` mengembalikan 404; `getTodayAttendance` mismatch tipe objek vs array; `env.ts` device key fallback beda dengan BE. | P0 |
| 16 | **Black Box Testing Readiness** | Backend `tests/`; Frontend (none) | **MOCK** | 4 file test backend (`test_auth`, `test_employees`, `test_errors`, `test_face`) berjalan dengan model di-mock dan belum dieksekusi lokal. | Belum ada test Black Box untuk alur absensi, rekap, evaluasi, contract FE (`test_contract_fe.py`), maupun skenario UI mobile. | P1 |
| 17 | **UAT Readiness** | Dokumentasi & Aplikasi E2E | **MISSING** | Belum ada instrumen UAT maupun sistem E2E yang berjalan. | Perlu aplikasi berjalan stabil di Android fisik + akun Admin + 7 karyawan terdaftar + skenario UAT Admin/HRD & Karyawan. | P1 |
| 18 | **Face Recognition & Liveness Evaluation Readiness (168 Trials)** | Frontend `evaluation.tsx`, `TrialConfigForm.tsx`, `SummaryTable.tsx`; Backend `VerificationAttempt` model | **PARTIAL** | UI Mode Pengujian (`dry_run`, 3 skenario × 56, varian 4R/A4/PHOTO/VIDEO, BRIGHT/DIM, 50/100 cm) dan kolom DB `verification_attempts` sudah ada. | Backend `evaluation.py` & `evaluation_service.py` belum ada; metrik **Precision, Recall, F1, mAP, FPS, EER** belum punya log per-komponen maupun skrip evaluasi/kalibrasi. | P0 |

---

## 2. Ketidaksesuaian Naskah KP vs Implementasi Aktual

1. **Firebase vs SQLite + FastAPI JWT:**
   - *Naskah (§3.3.8 & Daftar Gambar 3.6):* Menyebutkan Firebase Authentication dan Firebase Realtime Database sebagai backend autentikasi dan penyimpanan data.
   - *Aktual:* Seluruh sistem memakai **FastAPI + SQLite + JWT + bcrypt + X-Device-Key**; tidak ada satu pun dependency atau kode Firebase.
   - *Tindak Lanjut:* Putuskan apakah naskah BAB III disinkronkan ke arsitektur SQLite+FastAPI (rekomendasi, sesuai kode berjalan dan `project_BE.md`), atau bermigrasi ke Firebase.
2. **Dimensi Embedding FaceNet (128-d vs 512-d):**
   - *Naskah (§3.3.4):* Menyebut FaceNet menghasilkan vektor embedding berdimensi **128**.
   - *Aktual (`recognizer.py`, `models.py`):* `facenet-pytorch` `InceptionResnetV1(vggface2)` menghasilkan **512-d** (`2048` byte).
   - *Tindak Lanjut:* Perbarui keterangan dimensi pada naskah agar akurat dengan library `facenet-pytorch`.
3. **Alur Pengambilan Citra (Real-time Frame vs Video Clip 5 Detik):**
   - *Naskah (§1.5.3):* Menggambarkan kamera menangkap video real-time dan mengirim setiap frame ke YOLOv8.
   - *Aktual (`useScanMachine.ts`, `project_BE.md` D1):* Kamera merekam **1 klip video MP4 ≤ 5 detik** via `recordAsync`, lalu mengirimnya sekali ke `POST /attendance/verify` untuk diproses frame-by-frame di backend.
   - *Tindak Lanjut:* Perlu dijelaskan pada BAB IV/V naskah beserta pencatatan FPS aktual perangkat (target 24–30 fps).
4. **Sumber Landmark Wajah & Pelatihan Model YOLOv8:**
   - *Naskah (§3.3.5 & §3.1.6):* Menyebut Google Colab untuk pelatihan YOLOv8 deteksi wajah & liveness, namun §1.1 menyatakan model YOLOv8 dipakai tanpa pelatihan ulang hanya untuk lokasi wajah.
   - *Aktual:* `detector.py` hanya memuat model pretrained `arnabdhar/YOLOv8-Face-Detection`; liveness direncanakan memakai MediaPipe Face Mesh (bukan klasifikasi liveness YOLOv8).
   - *Tindak Lanjut:* Jelaskan peran MediaPipe Face Mesh di naskah dan hapus klaim training ulang jika tidak dilakukan, atau siapkan evaluasi mAP/Precision/Recall pada dataset uji wajah.
5. **Aktor & Platform Admin:**
   - *Naskah (§3.4.3):* Memisahkan aktor Admin/HRD dan Karyawan.
   - *Aktual:* Aplikasi mobile berbentuk **Kiosk + Admin dalam 1 APK**; karyawan tidak login dan tidak dapat melihat riwayat absensi pribadi kecuali lewat Admin. Web dashboard terpisah belum ada.

