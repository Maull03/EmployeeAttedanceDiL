# Sistem Absensi Karyawan Berbasis Pengenalan Wajah & Active Liveness

Aplikasi absensi karyawan *real-time* menggunakan verifikasi biometrik wajah (**YOLOv8 + MediaPipe FaceLandmarker + FaceNet 512-d**) yang dilengkapi **Active Liveness Detection** (kedip mata & toleh kepala berurutan) untuk mencegah pemalsuan foto/video (*spoofing*).

Sistem terdiri dari dua bagian dalam satu monorepo:
- **`frontend/`** — Aplikasi mobile **React Native + Expo** untuk perangkat kiosk & panel admin (perekaman video kamera depan, manajemen karyawan, laporan absensi, serta pengujian biometrik 168-trial).
- **`backend/`** — Server **FastAPI + SQLite** yang menjalankan seluruh pipeline Computer Vision dan penyimpanan data secara terpusat.

---

## Fitur Utama

### 1. Kiosk Absensi Real-Time
- **Check-in & Check-out WIB (`Asia/Jakarta`)**: Mencegah absen masuk ganda maupun absen pulang sebelum masuk pada hari yang sama.
- **Active Liveness Challenge**: Server menerbitkan tantangan acak (*single-use*, TTL 30 detik) berupa kedip mata (*blink*) atau kombinasi toleh kepala (*turn* kiri/kanan).
- **Anti-Spoof Gating**: Ekstraksi embedding dan pencocokan identitas FaceNet hanya dijalankan apabila pemeriksaan *active liveness* lolos.
- **Diagnostik Terkorelasi**: Setiap percobaan membawa header `X-Request-ID` untuk melacak waktu proses per tahap tanpa menyimpan video mentah atau data sensitif di log.

### 2. Panel Admin Mobile
- **Autentikasi JWT** (`Authorization: Bearer <token>`) dan validasi perangkat kiosk (`X-Device-Key`).
- **Manajemen Karyawan & Registrasi Wajah**: CRUD karyawan serta pengambilan sampel wajah multi-pose (`front`, `left`, `right`, `up`, `down`) dengan pemeriksaan kualitas ukuran wajah dan ketajaman (*blur check*).
- **Laporan Absensi & Ekspor CSV**: Rekap absensi harian dan ringkasan bulanan lengkap dengan ekspor UTF-8 CSV yang aman dari formula injection.
- **Modul Evaluasi Biometrik**: Mencatat percobaan pengujian terstruktur (`REAL`, `PRINT`, `SCREEN`), menghitung **FAR**, **FRR**, **Attack Rejection Rate (ARR)**, **Accuracy**, **EER**, serta kelengkapan matriks eksperimen **168 trial**.

---

## Arsitektur Sistem

Seluruh inferensi AI berjalan di laptop/server backend sehingga HP Android hanya bertugas merekam klip video singkat (`480p`, 5 detik) dan menampilkannya ke pengguna.

```mermaid
flowchart LR
    Phone["HP Android (Expo / Kiosk)"] -->|"1. POST /challenge"| API["FastAPI Backend (Uvicorn)"]
    API -->|"challenge_id + instruksi"| Phone
    Phone -->|"2. Rekam video 5 detik"| Phone
    Phone -->|"3. POST /verify (MP4)"| API
    API --> P1["Decode Video (OpenCV)"]
    P1 --> P2["Deteksi Wajah (YOLOv8)"]
    P2 --> P3["Landmark Wajah (MediaPipe)"]
    P3 --> P4["Active Liveness (EAR & solvePnP Yaw)"]
    P4 -->|Lolos| P5["Embedding 512-d (FaceNet)"]
    P5 --> P6["Matching Euclidean & Simpan DB"]
    P4 -->|Gagal| Reject["Tolak (LIVENESS_FAILED)"]
```

---

## Tech Stack

| Komponen | Teknologi |
| --- | --- |
| **Backend API** | Python `>=3.12`, FastAPI, Uvicorn (`--workers 1`), Pydantic Settings |
| **Database** | SQLite + SQLAlchemy (`data/app.db`) |
| **Computer Vision** | Ultralytics YOLOv8 (face), MediaPipe FaceLandmarker, FaceNet (`facenet-pytorch` VGGFace2), OpenCV, Pillow, NumPy |
| **Keamanan Backend** | `pyjwt` (HS256), `bcrypt`, `X-Device-Key`, IP sliding-window rate limiter |
| **Frontend Mobile** | React Native `0.88`, Expo SDK `~58`, Expo Router, TypeScript |
| **State & Networking FE** | Zustand, TanStack React Query, Axios, `expo-camera`, `expo-secure-store`, Zod |
| **Tooling & Test** | `pytest`, `ruff`, `uv`, Node test runner (`node --test`), `tsc`, ESLint (`expo lint`) |

---

## Struktur Direktori

```text
EmployeeAttedanceDiL/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # Endpoint auth, employees, attendance, reports, evaluation, health, dev
│   │   ├── core/            # Konfigurasi (.env), security JWT/device key, error handler
│   │   ├── db/              # Model ORM SQLAlchemy dan koneksi SQLite
│   │   ├── schemas/         # Schema request/response Pydantic
│   │   └── services/        # Pipeline CV (YOLO, MediaPipe, FaceNet, liveness, matcher) & layanan bisnis
│   ├── models/              # Bobot model lokal (model.pt, face_landmarker.task)
│   ├── scripts/             # download_model.py, create_admin.py, calibrate_liveness.py
│   ├── tests/               # Test suite backend (pytest)
│   ├── .env.example         # Template environment backend
│   └── pyproject.toml       # Dependensi Python & konfigurasi ruff/pytest
├── frontend/
│   ├── src/
│   │   ├── api/             # Klien HTTP Axios & definisi tipe API
│   │   ├── app/             # Route Expo Router (kiosk scan + admin tabs)
│   │   ├── features/        # Fitur absensi, kamera, registrasi, laporan, evaluasi
│   │   ├── lib/             # Helper env, format waktu WIB, penanganan error
│   │   └── store/           # Zustand auth & settings store
│   ├── tests/               # Unit test helper frontend
│   ├── .env                 # Konfigurasi URL API & Device Key kiosk
│   └── package.json         # Dependensi JS/Expo & skrip lint
├── docs/
│   └── audit/               # Laporan audit, traceability, roadmap, & reliabilitas
└── README.md
```

---

## Prasyarat

- **Python `>= 3.12`** (disarankan menggunakan [`uv`](https://docs.astral.sh/uv/) atau `venv`)
- **Node.js `>= 20`** dan **npm**
- **Perangkat Android Fisik** + aplikasi **Expo Go** (atau Development Build), terhubung melalui Wi-Fi LAN yang sama atau kabel USB + ADB
- Koneksi internet pada setup awal untuk mengunduh bobot model YOLOv8, MediaPipe FaceLandmarker, dan FaceNet (`vggface2`)

---

## Instalasi & Setup Awal

### 1. Setup Backend

```powershell
cd backend

# Buat virtual environment & install dependensi (pakai uv)
uv sync
# Atau menggunakan pip standar:
# python -m venv .venv
# .\.venv\Scripts\Activate.ps1
# pip install -e .

# Salin template environment lalu sesuaikan secret & key
Copy-Item .env.example .env
```

Edit `backend/.env` dan pastikan nilai berikut aman dan konsisten:
- `JWT_SECRET`: string acak panjang untuk signing token admin.
- `DEVICE_API_KEY`: kunci rahasia perangkat kiosk (harus sama persis dengan `EXPO_PUBLIC_DEVICE_KEY` di frontend).

Selanjutnya unduh model AI dan buat akun admin pertama:

```powershell
# Download model YOLOv8 Face & MediaPipe FaceLandmarker ke backend/models/
.\.venv\Scripts\python.exe scripts\download_model.py

# Buat user admin pertama secara interaktif
.\.venv\Scripts\python.exe scripts\create_admin.py
```

> [!NOTE]
> Model FaceNet (`InceptionResnetV1` pretrained `vggface2`) akan diunduh otomatis ke cache Torch saat server pertama kali dijalankan.

### 2. Setup Frontend

```powershell
cd frontend
npm install
```

Buat atau perbarui `frontend/.env`:

```env
EXPO_PUBLIC_API_BASE_URL=http://<IP_WIFI_LAPTOP>:8000/api/v1
EXPO_PUBLIC_DEVICE_KEY=<SAMAKAN_DENGAN_DEVICE_API_KEY_BACKEND>
```

---

## Cara Menjalankan Aplikasi

### 1. Jalankan Backend

Dari folder `backend/`:

```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --workers 1
```

> [!IMPORTANT]
> Gunakan `--workers 1` karena `ChallengeStore` dan `EmbeddingCache` disimpan di memori proses. Menjalankan multi-worker akan membuat challenge yang dibuat oleh worker A gagal diverifikasi di worker B.

Verifikasi server siap dengan membuka `http://127.0.0.1:8000/api/v1/health` dan memastikan `models` (`yolo`, `landmarks`, `facenet`) seluruhnya `true`.

### 2. Jalankan Frontend

Dari folder `frontend/`:

```powershell
npx expo start -c
```

### 3. Hubungkan HP Android ke Backend

Pilih salah satu mode koneksi di bawah ini:

#### Opsi A — Koneksi via Wi-Fi LAN
1. Pastikan laptop dan HP Android tersambung ke **jaringan Wi-Fi yang sama** (bukan data seluler 4G).
2. Cek IP Wi-Fi laptop di PowerShell:
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -like "*Wi-Fi*" }
   ```
3. Pastikan `EXPO_PUBLIC_API_BASE_URL` pada `frontend/.env` (atau menu **Pengaturan / ikon gear** di aplikasi) mengarah ke `http://<IP_WIFI_LAPTOP>:8000/api/v1`.
4. Izinkan port `8000` di Windows Firewall pada jaringan Private/LAN.

#### Opsi B — Koneksi via Kabel Data USB (`adb reverse`, lebih stabil)
Cocok digunakan saat Wi-Fi memblokir traffic antar-perangkat (*AP isolation*) atau sering putus saat upload video:
1. Aktifkan **USB Debugging** di Developer Options HP dan hubungkan kabel data (mode Transfer File/MTP, klik *Allow*).
2. Pastikan perangkat terdeteksi di terminal laptop:
   ```powershell
   adb devices
   adb reverse tcp:8000 tcp:8000
   adb reverse tcp:8081 tcp:8081
   ```
3. Pada aplikasi HP (ikon **gear** di pojok kanan atas), ubah Target URL server ke:
   `http://127.0.0.1:8000/api/v1`

---

## Konfigurasi Environment Utama

### `backend/.env`

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `APP_ENV` | `dev` | Mode aplikasi (`dev` mengaktifkan endpoint `/api/v1/dev/*`). |
| `DATABASE_URL` | `sqlite:///./data/app.db` | Lokasi database SQLite. |
| `JWT_SECRET` | `change-me` | Secret penandatangan JWT admin (HS256). |
| `DEVICE_API_KEY` | `change-me-device-key` | Nilai wajib header `X-Device-Key` untuk endpoint kiosk. |
| `YOLO_STRIDE` | `3` | Interval frame untuk deteksi wajah YOLOv8 saat verifikasi video. |
| `CHALLENGE_MODE` | `random` | Mode challenge liveness (`random`, `blink`, `turn`). |
| `CHALLENGE_TTL_SECONDS` | `30` | Masa berlaku challenge sekali pakai (detik). |
| `LIVENESS_WINDOW_SECONDS` | `5.0` | Durasi rekaman klip absensi (detik). |
| `EAR_THRESHOLD` | `0.2` | Ambang batas Eye Aspect Ratio untuk mendeteksi kedipan mata. |
| `YAW_THRESHOLD_DEG` | `25.0` | Ambang sudut toleh kepala minimal (derajat). |
| `FACE_MATCH_THRESHOLD` | `1.0` | Ambang batas jarak Euclidean embedding 512-d FaceNet. |
| `MAX_VIDEO_MB` | `15` | Batas maksimal ukuran file video yang diunggah (MiB). |
| `VERIFY_RATE_LIMIT_PER_MIN` | `10` | Batas permintaan `/verify` per IP klien non-admin per menit. |

### `frontend/.env`

| Variabel | Keterangan |
| --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | URL base API backend (contoh: `http://192.168.1.10:8000/api/v1`). |
| `EXPO_PUBLIC_DEVICE_KEY` | Key perangkat kiosk yang dikirim pada header `X-Device-Key`. |

> [!TIP]
> Perubahan Target URL dan Device Key yang disimpan dari layar Pengaturan aplikasi disimpan di `SecureStore` dan menimpa nilai default `.env`.

---

## Ringkasan API (`/api/v1`)

Dokumentasi interaktif Swagger tersedia saat backend aktif di `http://127.0.0.1:8000/docs`.

| Grup | Endpoint | Auth | Deskripsi |
| --- | --- | --- | --- |
| Health | `GET /health` | Publik | Status server, kesiapan 3 model AI, jumlah karyawan terdaftar |
| Auth | `POST /auth/login` | Publik | Login admin dan terbitkan token JWT |
| Auth | `GET /auth/me` | Admin JWT | Profil admin yang sedang login |
| Kiosk | `POST /attendance/challenge` | `X-Device-Key` | Terbitkan challenge active liveness sekali pakai |
| Kiosk | `POST /attendance/verify` | `X-Device-Key` | Unggah klip MP4 untuk verifikasi liveness + wajah & catat absen |
| Kiosk | `GET /attendance/today` | `X-Device-Key` | Status masuk/pulang seluruh karyawan aktif hari ini (WIB) |
| Karyawan | `GET / POST /employees` | Admin JWT | Daftar dan tambah data karyawan |
| Karyawan | `GET / PATCH / DELETE /employees/{id}` | Admin JWT | Detail, ubah, dan nonaktifkan karyawan |
| Wajah | `POST / GET / DELETE /employees/{id}/face` | Admin JWT | Registrasi foto wajah multi-pose, cek info, dan hapus embedding |
| Laporan | `GET /reports/attendance` | Admin JWT | Riwayat absensi harian terfilter |
| Laporan | `GET /reports/monthly` | Admin JWT | Agregasi total kehadiran bulanan per karyawan |
| Laporan | `GET /reports/export.csv` | Admin JWT | Unduh rekap absensi format UTF-8 CSV |
| Evaluasi | `GET /evaluation/trials` | Admin JWT | Daftar trial eksperimen beserta metrik pipeline per tahap |
| Evaluasi | `DELETE /evaluation/trials/{trial_id}` | Admin JWT | Hapus satu entri trial tertentu |
| Evaluasi | `GET /evaluation/summary` | Admin JWT | Ringkasan FAR, FRR, ARR, EER, dan kelengkapan matriks 168 trial |
| Evaluasi | `GET /evaluation/export.csv` | Admin JWT | Unduh seluruh data trial pengujian dalam format CSV |
| Dev Only | `POST /dev/analyze-video` | Admin JWT | Analisis seri EAR/yaw per frame untuk kalibrasi (`APP_ENV=dev`) |

---

## Pengujian & Pemeriksaan Kualitas Kode

### Backend (`backend/`)

```powershell
# Lint Python
.\.venv\Scripts\ruff.exe check .

# Jalankan seluruh unit & integration test (termasuk real models & reliability suite)
.\.venv\Scripts\pytest.exe -v
```

### Frontend (`frontend/`)

```powershell
# Unit test helper non-UI (WIB time, reason mapping, scan diagnostics)
node --test tests/frontend_helpers.test.mjs

# TypeScript type check
npx tsc --noEmit

# ESLint Expo
npx expo lint
```

---

## Troubleshooting

- **"Server Tidak Terhubung" di HP**:
  1. Pastikan server Uvicorn aktif di port `8000` dengan `--host 0.0.0.0`.
  2. Cek apakah HP memakai data seluler 4G atau Wi-Fi berbeda. Jika pakai kabel USB, jalankan `adb reverse tcp:8000 tcp:8000` dan arahkan target aplikasi ke `http://127.0.0.1:8000/api/v1`.
  3. Periksa apakah IP Wi-Fi laptop berubah setelah reconnect router, lalu sesuaikan di menu **Pengaturan (ikon gear)** aplikasi.
- **Error `DEVICE_KEY_INVALID` (`403`)**:
  Nilai `DEVICE_API_KEY` di `backend/.env` dan `EXPO_PUBLIC_DEVICE_KEY` (atau setting di aplikasi) tidak cocok.
- **Error `CHALLENGE_EXPIRED` saat verifikasi**:
  Pastikan jam perekaman + unggah masih berada dalam batas `CHALLENGE_TTL_SECONDS` (default 30 detik) dan backend dijalankan dengan `--workers 1`.
- **Verifikasi sering gagal `NO_FACE` / `LIVENESS_FAILED`**:
  Pastikan pencahayaan cukup merata ke wajah, posisi wajah menghadap kamera depan secara penuh sebelum melakukan kedipan atau tolehan jelas selama jendela 5 detik.

---

## Dokumentasi Tambahan

- [Audit Proyek](docs/audit/01-project-audit.md)
- [Traceability Kebutuhan](docs/audit/02-requirements-traceability.md)
- [Roadmap Implementasi](docs/audit/03-implementation-roadmap.md)
- [Laporan Integrasi Frontend](docs/audit/04-frontend-integration-report.md)
- [Panduan Smoke Test Perangkat Android](docs/audit/05-android-device-smoke-test.md)
- [Laporan Reliabilitas Liveness Phase 5.2.2](docs/audit/06-liveness-reliability-report.md)
- [Spesifikasi Backend](backend/project_BE.md) & [Spesifikasi Frontend](frontend/project_FE.md)
