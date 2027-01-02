# 06 — Local Demo Runbook

**Target Environment:** One Windows 10/11 office PC running FastAPI backend + built React SPA on `http://localhost:8000`  
**Schedule:** `08:00`–`15:30` WIB (`Asia/Jakarta`)  
**Release Gate:** Keep `FACE_VERIFICATION_RELEASE_APPROVED=false` (demo/dry-run mode) until biometric calibration is approved.

## 1. Prerequisites Check (No Secrets Exposed)

```powershell
Set-Location "d:\Coding\Project KP\EmployeeAttedanceDiL"
.\backend\.venv\Scripts\python.exe --version
node --version
Get-Item .\backend\models\model.pt, .\backend\models\face_landmarker.task | Select-Object Name, Length
Get-PnpDevice -Class Camera -ErrorAction SilentlyContinue | Select-Object Status, FriendlyName
```

Expected:
- Python `3.12.x`, Node `24.x` (or `20+`).
- `model.pt` (`~6.2 MB`) and `face_landmarker.task` (`~3.8 MB`) present.
- Camera shows `Status = OK` (`Logi C270 HD WebCam` when connected, or integrated `USB Camera`).

## 2. Clean Startup

```powershell
.\start-workstation.ps1
```

Options:
- `.\start-workstation.ps1 -NoBrowser` — start server without opening a browser tab.
- `.\start-workstation.ps1 -RebuildWeb` — rebuild `web\dist` before launching.
- `.\start-workstation.ps1 -Port 8000` — explicit port (must match `WORKSTATION_ALLOWED_ORIGINS`).

Verify health endpoint in a second terminal:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/health" | ConvertTo-Json -Depth 4
```

Expected output:
- `status`: `"ok"`
- `models.yolo`: `true`
- `models.landmarks`: `true`
- `models.facenet`: `true`
- `face_verification_release_approved`: `false` (expected during handover)

## 3. Repeatable Demo Flow

1. **Open Admin Panel:** Navigate to `http://localhost:8000/admin/login`. Sign in with the provisioned local Admin credentials (never store credentials in docs or scripts).
2. **Verify Dashboard (`/admin`):** Confirm AI model badges (`YOLOv8: Aktif`, `MediaPipe Landmarker: Aktif`, `FaceNet 512-d: Aktif`).
3. **Activate Kiosk Session (`/admin/workstation`):**
   - Enter label (e.g., `Office-PC-01`) and click **Aktifkan Kiosk Browser Ini**.
   - Confirm badge changes to **Aktif** and row appears in Riwayat Sesi Kiosk (12-hour `HttpOnly` cookie).
   - Click **Aktifkan / Deteksi Kamera** to confirm live video preview (video only, no microphone icon).
4. **Employee Management (`/admin/employees`):**
   - Click **+ Tambah Karyawan**, confirm auto-ID preview (`EMPxxx`), create a demo employee.
   - Verify search, status filter tabs (`Semua`, `Aktif`, `Nonaktif`), Edit, and soft delete/reactivate.
5. **5-Pose Face Enrollment (`/admin/employees/{id}/face`):**
   - Capture 5 distinct poses (`Depan`, `Kiri`, `Kanan`, `Atas`, `Bawah`) under even lighting.
   - Click **Unggah & Daftarkan 5 Pose**; confirm `Tersimpan: 5`.
   - Test **Hapus (5)** modal safety: confirm dialog appears before deleting; click **Batal** to preserve samples.
6. **Kiosk Attendance Flow (`http://localhost:8000/`):**
   - Choose **Masuk** or **Pulang**, click **Mulai Pindai**.
   - Follow randomized active liveness instruction (blink or sequential head turn) during 5-second recording.
   - Observe dry-run result card (`Verifikasi Uji Coba Berhasil` / rejected reason) and 4-second auto-reset.
   - Reminder: while `FACE_VERIFICATION_RELEASE_APPROVED=false`, dry-run does not mutate operational `attendance_records`.
7. **History, Reports & Evaluation:**
   - `/admin/attendance`: filter by date range and employee.
   - `/admin/reports`: view monthly summary, daily details, and click **Ekspor CSV**.
   - `/admin/evaluation`: review scenario table, trial list, filter, and **Ekspor Evaluasi CSV**.

## 4. Clean Shutdown & Restart Verification

```powershell
.\stop-workstation.ps1
```

Expected: `Stopped workstation server (PID: <id>).` (only stops processes matching `uvicorn|app\.main:app`).  
Restart with `.\start-workstation.ps1` and verify previously saved employees, enrollments, and records persist in `backend\data\app.db`.
