# 02 — Panduan Instalasi & Deployment Workstation

**Target Platform:** Satu PC Kantor Windows (Google Chrome / Microsoft Edge + Logitech USB Webcam)  
**Origin Resmi:** `http://localhost:8000` (loopback lokal `127.0.0.1:8000`)

---

## 1. Prasyarat Perangkat & Lunak

| Komponen | Spesifikasi / Versi |
|---|---|
| Sistem Operasi | Windows 10/11 dengan Windows PowerShell 5.1+ |
| Browser | Google Chrome (prioritas) atau Microsoft Edge terbaru |
| Kamera | Logitech USB Webcam (disarankan; webcam standar didukung sebagai fallback) |
| Python | `>= 3.12` (disarankan menggunakan `uv` untuk manajemen `backend/.venv`) |
| Node.js | `>= 20` + `npm` (untuk build ulang `web/dist` bila kode frontend berubah) |
| Koneksi Internet | Hanya diperlukan saat instalasi dependensi dan unduh bobot model AI pertama kali |

---

## 2. Setup Backend (`backend/`)

```powershell
cd backend

# Instal dependensi menggunakan uv
uv sync

# Alternatif menggunakan venv + pip standar:
# python -m venv .venv
# .\.venv\Scripts\Activate.ps1
# pip install -e .

# Salin template environment
Copy-Item .env.example .env
```

Buka `backend/.env` dan pastikan nilai berikut dikonfigurasi aman (gunakan string acak panjang untuk secret):

| Variabel | Rekomendasi | Fungsi |
|---|---|---|
| `APP_ENV` | `dev` (saat kalibrasi/uji) atau `prod` | `prod` menonaktifkan origin Vite `:5173` dan `/api/v1/dev/*` |
| `DATABASE_URL` | `sqlite:///./data/app.db` | Lokasi berkas database SQLite lokal |
| `JWT_SECRET` | `<STRING_ACAK_MIN_32_KARAKTER>` | Secret HS256 untuk token login Admin |
| `DEVICE_API_KEY` | `<KUNCI_RAHASIA_PERANGKAT>` | Kunci kompatibilitas legacy `X-Device-Key` |
| `WORK_TIMEZONE` | `Asia/Jakarta` | Zona waktu jadwal absensi |
| `WORK_START_TIME` | `08:00` | Batas masuk `ON_TIME` |
| `WORK_END_TIME` | `15:30` | Batas pulang `ON_TIME` |
| `FACE_MATCH_THRESHOLD` | `1.0` | **Jangan diubah** sebelum kalibrasi empiris perusahaan selesai |
| `FACE_VERIFICATION_RELEASE_APPROVED` | `false` | **Tetap `false`** hingga persetujuan rilis biometrik perusahaan |
| `KIOSK_SESSION_TTL_HOURS` | `12` | Durasi masa berlaku cookie sesi browser Kiosk |

---

## 3. Unduh Bobot Model AI

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\download_model.py
```

Pastikan dua file berikut ada di `backend/models/`:
- `model.pt` — YOLOv8 Face Detection (`arnabdhar/YOLOv8-Face-Detection`)
- `face_landmarker.task` — MediaPipe FaceLandmarker (`float16`)

Model ketiga (**FaceNet** `InceptionResnetV1` pretrained `vggface2`) diunduh otomatis oleh `facenet-pytorch` ke cache Torch saat server pertama kali dijalankan.

---

## 4. Inisialisasi Database SQLite & Akun Admin

Database SQLite dibuat otomatis di `backend/data/app.db` saat FastAPI start. Skema aditif (`ensure_additive_schema` di `backend/app/db/migrations.py`) memastikan tabel `kiosk_sessions` dan kolom `check_in_status` / `check_out_status` pada `attendance_records` tersedia tanpa menimpa atau melakukan backfill pada riwayat lama.

Buat akun Administrator pertama secara interaktif:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\create_admin.py
```

---

## 5. Build Frontend Web (`web/`)

```powershell
cd web
npm install
npm run build
```

Build menghasilkan `web/dist/` yang otomatis dilayani pada origin yang sama oleh FastAPI (`mount_spa_if_built` di `backend/app/main.py`).

---

## 6. Menjalankan & Menghentikan Workstation

### Start Otomatis (Root Repositori)
```powershell
.\start-workstation.ps1
```
Skrip memeriksa `.venv`, keberadaan `model.pt` dan `face_landmarker.task`, membangun `web/dist` bila belum ada (atau jika `-RebuildWeb` diberikan), memastikan port `8000` bebas, menyalakan Uvicorn single-worker di `127.0.0.1:8000`, menunggu `/api/v1/health` bernilai `ok`, lalu membuka Chrome (fallback Edge) ke `http://localhost:8000`.

### Stop Otomatis (Root Repositori)
```powershell
.\stop-workstation.ps1
```
Skrip mencari proses `uvicorn` / `app.main:app` pada port `8000` dan menghentikannya secara aman.

### Start Manual (Opsional)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --workers 1
```

> **Wajib `--workers 1`:** `ChallengeStore`, `EmbeddingCache`, dan rate limiter berada di memori proses. Multi-worker akan menggagalkan verifikasi challenge.

---

## 7. Backup & Restore SQLite

Selalu hentikan server terlebih dahulu (`.\stop-workstation.ps1`) agar berkas SQLite konsisten saat disalin.

### Backup
```powershell
.\stop-workstation.ps1
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
New-Item -ItemType Directory -Force -Path "backup_db" | Out-Null
Copy-Item "backend\data\app.db" "backup_db\app_$stamp.db"
.\start-workstation.ps1
```

### Restore
```powershell
.\stop-workstation.ps1
Copy-Item "backup_db\app_<TIMESTAMP>.db" "backend\data\app.db" -Force
.\start-workstation.ps1
```

> Simpan salinan cadangan di media terproteksi. Berkas `app.db` berisi embedding biometrik wajah karyawan dan akun admin ter-hash.
