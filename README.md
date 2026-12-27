# Sistem Absensi Karyawan — Web Workstation Lokal

Sistem absensi karyawan berbasis pengenalan wajah (**YOLOv8 + MediaPipe FaceLandmarker + FaceNet 512-d**) dan **Active Liveness Detection** (kedip mata & toleh kepala berurutan) untuk **PT Hadi Scada Inovasindo**.

Platform utama saat ini adalah **Web Workstation Lokal** pada satu PC kantor Windows (`web/` + `backend/`), menggunakan **Google Chrome** atau **Microsoft Edge** dan **Logitech USB Webcam**. Aplikasi mobile lama **React Native + Expo** tetap disimpan utuh di folder `frontend/` sebagai arsip/source pengembangan sebelumnya.

> **Status Rilis Biometrik:** `FACE_VERIFICATION_RELEASE_APPROVED=false` (belum disetujui untuk absensi operasional tanpa pengawasan). Risiko *False Acceptance* masih terbuka dan diserahkan untuk kalibrasi empiris oleh tim teknis perusahaan. Lihat [docs/final/06-face-recognition-company-handover.md](docs/final/06-face-recognition-company-handover.md).

---

## Arsitektur Sistem

Seluruh komponen inti berjalan lokal pada satu PC Windows (`127.0.0.1:8000`) sehingga data biometrik tidak dikirim keluar jaringan:

```text
Logitech USB Webcam (video saja, tanpa mikrofon)
        │
        ▼
Browser Chrome / Edge (React 19 + Vite SPA di web/dist)
  ├── Kiosk Absensi (/ dan /kiosk) — HttpOnly cookie kiosk_session
  └── Panel Admin (/admin)          — Admin JWT (sessionStorage)
        │  HTTP same-origin (http://localhost:8000/api/v1)
        ▼
FastAPI Backend (Uvicorn --host 127.0.0.1 --port 8000 --workers 1)
  ├── Video Decode (OpenCV MP4 / Chromium WebM VFR)
  ├── YOLOv8 Face Detection
  ├── MediaPipe FaceLandmarker (EAR & solvePnP Yaw)
  ├── Active Liveness Gate (anti-spoof: blink / sequential head turn)
  ├── FaceNet InceptionResnetV1 VGGFace2 (512-d L2-normalized)
  ├── Euclidean Matching (FACE_MATCH_THRESHOLD=1.0)
  └── SQLite Database (backend/data/app.db) + Ekspor CSV
```

---

## Tech Stack

| Komponen | Teknologi |
| --- | --- |
| **Web Frontend (`web/`)** | React 19, TypeScript, Vite 6, React Router 7, TanStack React Query 5, Zustand 5, Lucide React |
| **Backend API (`backend/`)** | Python `>=3.12`, FastAPI, Uvicorn (`--workers 1`), Pydantic Settings |
| **Database** | SQLite + SQLAlchemy (`backend/data/app.db`) + migrasi aditif (`app/db/migrations.py`) |
| **Computer Vision** | Ultralytics YOLOv8 (face), MediaPipe FaceLandmarker, FaceNet (`facenet-pytorch` VGGFace2), OpenCV, Pillow, NumPy |
| **Keamanan** | Admin JWT HS256 (`pyjwt`, `bcrypt`), `HttpOnly; SameSite=Strict` `kiosk_session` cookie (SHA-256 hash), `X-Workstation-Client: web` CSRF defense, loopback Origin allow-list, rate limiter |
| **Pengujian & Lint** | `pytest`, `ruff`, `tsc`, `eslint`, `vitest` |
| **Legacy Mobile (`frontend/`)** | React Native + Expo SDK ~58 (dipertahankan sebagai arsip; bukan platform delivery utama) |

---

## Kebutuhan Sistem

- **OS:** Windows PC dengan PowerShell 5.1+
- **Browser:** Google Chrome atau Microsoft Edge (mendukung `MediaDevices` dan `MediaRecorder` WebM/MP4)
- **Kamera:** Logitech USB Webcam (disarankan; auto-prioritas berdasarkan label `logitech`/`logi`)
- **Python:** `>= 3.12` (disarankan menggunakan `uv` atau `venv`)
- **Node.js:** `>= 20` dan `npm` (diperlukan untuk build ulang `web/`)
- Koneksi internet hanya diperlukan saat instalasi awal dependensi dan unduh bobot model AI.

---

## Instalasi & Setup Awal

### 1. Setup Backend (`backend/`)

```powershell
cd backend

# Opsi A: menggunakan uv (disarankan)
uv sync

# Opsi B: venv + pip
# python -m venv .venv
# .\.venv\Scripts\Activate.ps1
# pip install -e .

# Salin template konfigurasi
Copy-Item .env.example .env
```

Edit `backend/.env` dan ganti seluruh nilai rahasia dengan nilai acak yang aman (lihat tabel **Konfigurasi Environment** di bawah).

### 2. Unduh Model AI

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\download_model.py
```

Skrip mengunduh:
- `backend/models/model.pt` (YOLOv8 Face Detection)
- `backend/models/face_landmarker.task` (MediaPipe FaceLandmarker)

Model FaceNet (`InceptionResnetV1` pretrained `vggface2`) diunduh otomatis ke cache Torch saat server pertama kali dijalankan.

### 3. Inisialisasi Database & Akun Admin

Database SQLite (`backend/data/app.db`) dan migrasi aditif (`ensure_additive_schema`) dijalankan otomatis saat server FastAPI start. Untuk membuat akun Administrator pertama:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\create_admin.py
```

### 4. Build Frontend Web (`web/`)

```powershell
cd web
npm install
npm run build
```

Hasil build tersimpan di `web/dist` dan otomatis dilayani satu-origin oleh FastAPI di `http://localhost:8000`.

---

## Konfigurasi Environment (`backend/.env`)

Gunakan placeholder aman; jangan pernah membagikan atau melakukan commit file `.env`.

| Variabel | Default / Contoh | Keterangan |
| --- | --- | --- |
| `APP_ENV` | `dev` | `dev` mengizinkan proxy Vite `:5173` dan endpoint `/api/v1/dev/*`. |
| `DATABASE_URL` | `sqlite:///./data/app.db` | Lokasi berkas SQLite lokal. |
| `JWT_SECRET` | `<STRING_ACAK_PANJANG>` | Secret penandatangan token JWT Admin (HS256). Wajib diganti. |
| `JWT_EXPIRE_MINUTES` | `480` | Masa aktif token login Admin (menit). |
| `DEVICE_API_KEY` | `<KUNCI_RAHASIA_PERANGKAT>` | Kunci opsional untuk kompatibilitas klien legacy (`X-Device-Key`). Wajib diganti. |
| `WORK_TIMEZONE` | `Asia/Jakarta` | Zona waktu resmi jadwal absensi (WIB). |
| `WORK_START_TIME` | `08:00` | Batas absen masuk `ON_TIME` (`<= 08:00:00` WIB). |
| `WORK_END_TIME` | `15:30` | Batas absen pulang `ON_TIME` (`>= 15:30:00` WIB). |
| `FACE_MATCH_THRESHOLD` | `1.0` | Ambang jarak Euclidean 512-d (**belum dikalibrasi final**). |
| `FACE_VERIFICATION_RELEASE_APPROVED` | `false` | Gerbang rilis biometrik. Tetap `false` sampai kalibrasi FA disetujui perusahaan. |
| `KIOSK_SESSION_TTL_HOURS` | `12` | Masa berlaku cookie sesi browser Kiosk (jam). |
| `CHALLENGE_TTL_SECONDS` | `30` | Masa berlaku challenge active liveness sekali pakai (detik). |
| `LIVENESS_WINDOW_SECONDS` | `5.0` | Durasi rekaman klip absensi (detik). |
| `MAX_VIDEO_MB` | `15` | Batas maksimum unggahan video (MiB). |
| `VERIFY_RATE_LIMIT_PER_MIN` | `10` | Batas permintaan `/verify` per menit untuk klien non-admin. |

---

## Menjalankan & Menghentikan Workstation

### Menjalankan Otomatis (Disarankan)

Dari folder root repositori:

```powershell
.\start-workstation.ps1
```

Opsi tambahan:
- `.\start-workstation.ps1 -RebuildWeb` — build ulang `web/dist` sebelum start.
- `.\start-workstation.ps1 -NoBrowser` — jalankan server tanpa membuka browser otomatis.
- `.\start-workstation.ps1 -Port 8000` — gunakan port tertentu.

### Menghentikan Workstation

```powershell
.\stop-workstation.ps1
```

### Menjalankan Backend Secara Manual

```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --workers 1
```

> **Penting:** Wajib menggunakan `--workers 1` karena `ChallengeStore`, `EmbeddingCache`, dan `_IpRateLimiter` disimpan di memori proses.

---

## Penggunaan Aplikasi

### Akses Panel Admin (`/admin/login`)
1. Buka `http://localhost:8000/admin/login` (atau klik tombol **Admin** di kanan atas layar Kiosk).
2. Login menggunakan akun dari `scripts/create_admin.py`.
3. Menu utama Admin:
   - **Dashboard (`/admin`)** — ringkasan KPI harian, kesehatan model AI, dan tabel absensi hari ini.
   - **Karyawan (`/admin/employees`)** — CRUD lengkap dengan **ID otomatis (`EMP001`, `EMP002`, …)**, modal Detail, Edit (termasuk status aktif), soft-delete/reaktivasi, dan Hapus Permanen terkonfirmasi.
   - **Registrasi Wajah (`/admin/face-registration`)** — pengambilan 5 pose (`front`, `left`, `right`, `up`, `down`) dengan cek kualitas `NO_FACE`, `MULTIPLE_FACES`, `FACE_TOO_SMALL`, `IMAGE_BLURRY`, dan pencegahan frame duplikat.
   - **Riwayat Absensi (`/admin/attendance`)** — filter rentang tanggal & karyawan.
   - **Laporan (`/admin/reports`)** — rekap bulanan, detail harian, dan ekspor CSV (8 kolom dengan klasifikasi, aman dari formula injection).
   - **Evaluasi (`/admin/evaluation`)** — ringkasan matriks 168 percobaan (`REAL`, `PRINT`, `SCREEN`), FAR, FRR, ARR, Akurasi, status EER, dan ekspor CSV.
   - **Workstation (`/admin/workstation`)** — aktivasi/pencabutan sesi browser Kiosk, uji webcam Logitech, dan status release gate.

### Aktivasi & Penggunaan Kiosk (`/`, `/kiosk`)
1. Setelah login Admin, buka menu **Workstation**, isi label (mis. `Lobby PC-01`), lalu klik **Aktifkan Kiosk Browser Ini**.
2. Buka `http://localhost:8000/kiosk` dan klik **Aktifkan Kamera** satu kali untuk memberikan izin **video saja** (tanpa mikrofon). Browser otomatis memprioritaskan webcam berlabel Logitech/Logi dan menampilkan pemilih bila ada lebih dari satu Logitech.
3. Karyawan tidak perlu login: pilih **Masuk** atau **Pulang**, klik **Mulai Pindai**, ikuti hitungan mundur `3-2-1`, lalu lakukan gerakan *active liveness* (`Silakan berkedip` atau toleh kiri/kanan) dalam jendela `5` detik.
4. Selama `FACE_VERIFICATION_RELEASE_APPROVED=false`, Kiosk otomatis mengirim `dry_run=true` dan kartu hasil menampilkan **Verifikasi Uji Coba Berhasil** dengan badge **Mode Uji Coba · Tidak disimpan ke database absensi**.

---

## Jadwal Kerja Resmi (`Asia/Jakarta` / WIB)

- **Absen Masuk (`check_in`):** `<= 08:00:00` → `ON_TIME`; `> 08:00:00` → `LATE`.
- **Absen Pulang (`check_out`):** `< 15:30:00` → `EARLY_DEPARTURE`; `>= 15:30:00` → `ON_TIME`.
- Absensi terlambat dan pulang cepat tetap dicatat setelah verifikasi berhasil (tanpa *grace period* atau perhitungan gaji otomatis).

---

## Keamanan Localhost

- Backend terikat hanya ke `127.0.0.1:8000` (bukan ekspos ke jaringan publik).
- Cookie `kiosk_session` bersifat `HttpOnly` dan `SameSite=Strict`, disimpan di SQLite sebagai hash SHA-256, dan terpisah penuh dari Admin JWT (`kiosk_session` tidak bisa mengakses endpoint `/admin`).
- Permintaan mutasi cookie wajib membawa header `X-Workstation-Client: web` dan `Origin` loopback yang diizinkan (`WORKSTATION_ALLOWED_ORIGINS`).
- Tidak ada API key atau device key yang tertanam pada bundle JavaScript `web/dist`.

---

## Perintah Pengujian

### Backend (`backend/`)
```powershell
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\pytest.exe -v
```

### Web Frontend (`web/`)
```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Keterbatasan Biometrik & Status Serah Terima

- **False Acceptance Belum Terselesaikan:** Pada pilot fisik di ambang `FACE_MATCH_THRESHOLD=1.0`, satu subjek tidak terdaftar (`unk_01`) memperoleh jarak `0.8931` (`flat_nearest`) dan keliru diterima oleh keempat strategi matching.
- **Gerbang Rilis Tetap Terkunci:** `FACE_VERIFICATION_RELEASE_APPROVED=false` dipertahankan agar absensi operasional tidak berjalan sebelum kalibrasi empiris perusahaan selesai.
- **Perangkat Fisik Logitech:** Pengujian otomatis browser Chrome/Edge telah lolos dengan kamera virtual; validasi fisik pada unit Logitech USB Webcam masih berstatus **PENDING**.
- **Alat Diagnostik FA-2:** Tersimpan terpisah pada branch `fix/face-recognition-false-acceptance` (`find_top_k`, `compare_matching_strategies`, `prepare_repro_db.py`, `run_repro_scan.py`) agar tidak mencemari cabang produksi utama.

---

## Dokumentasi Lengkap & Serah Terima Perusahaan

- [01 — Ringkasan Akhir Proyek](docs/final/01-final-project-summary.md)
- [02 — Instalasi & Deployment Workstation](docs/final/02-installation-and-deployment.md)
- [03 — Panduan Pengguna Admin & Kiosk](docs/final/03-admin-and-kiosk-user-guide.md)
- [04 — Laporan Pengujian & Verifikasi](docs/final/04-testing-and-verification-report.md)
- [05 — Keterbatasan & Risiko Operasional](docs/final/05-known-limitations.md)
- [06 — Serah Terima Kalibrasi Face Recognition](docs/final/06-face-recognition-company-handover.md)
- [07 — Checklist Serah Terima Perusahaan](docs/final/07-company-handover-checklist.md)
- [08 — Catatan Pembaruan Laporan KP](docs/final/08-kp-report-update-notes.md)
