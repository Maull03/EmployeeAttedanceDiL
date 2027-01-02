# 07 — Deployment & Company Handover Guide

**Institution:** PT Hadi Scada Inovasindo  
**Deployment Model:** Single Windows 10/11 office PC (`http://localhost:8000`), single Uvicorn worker (`--workers 1`), local SQLite storage.

## 1. Software & Hardware Requirements

| Component | Tested Version / Specification |
|---|---|
| OS | Windows 10/11 64-bit (`Windows 11 Pro Build 26300` tested) |
| Shell | Windows PowerShell `5.1+` |
| Python | `3.12.16` (venv at `backend\.venv`) |
| Node.js / npm | `v24.21.0` / `12.2.2` (only needed to rebuild `web\dist`) |
| Browser | Google Chrome `159+` or Microsoft Edge `159+` |
| Webcam | Logitech USB Webcam (C270 target) or standard UVC webcam (`video-only`, no microphone) |
| CPU / RAM / Disk | Ryzen 5 6600H / `13.75 GB` RAM / >= `10 GB` free disk recommended |

## 2. Required Model Assets (`backend\models\`)

- `model.pt` (`6,247,065` bytes) — YOLOv8 face detector.
- `face_landmarker.task` (`3,758,596` bytes) — MediaPipe FaceLandmarker.
- FaceNet `InceptionResnetV1` (`vggface2`) — downloaded/cached by `facenet-pytorch`.

## 3. Environment Variables (Names Only — Do NOT Commit Values)

Defined in `backend\.env` (reference `backend\.env.example` template):
- App & DB: `APP_ENV`, `DATABASE_URL`, `TIMEZONE`, `CORS_ORIGINS`
- Auth & Security: `JWT_SECRET`, `JWT_EXPIRE_MINUTES`, `DEVICE_API_KEY`, `KIOSK_SESSION_TTL_HOURS`, `KIOSK_COOKIE_NAME`, `WORKSTATION_ALLOWED_ORIGINS`
- Work Schedule: `WORK_TIMEZONE` (`Asia/Jakarta`), `WORK_START_TIME` (`08:00`), `WORK_END_TIME` (`15:30`)
- AI & Liveness: `YOLO_CONF`, `YOLO_IMGSZ`, `YOLO_STRIDE`, `MIN_FACE_PX`, `FACE_CROP_MARGIN`, `CHALLENGE_MODE`, `CHALLENGE_TTL_SECONDS`, `LIVENESS_WINDOW_SECONDS`, `WINDOW_TOLERANCE_SECONDS`, `EAR_THRESHOLD`, `EAR_MIN_FRAMES`, `EAR_MAX_FRAMES`, `YAW_THRESHOLD_DEG`, `YAW_SIGN`, `FRONTAL_YAW_MAX_DEG`
- Matching & Gate: `FACE_MATCH_THRESHOLD` (`1.0` initial), `REGISTER_MIN_VALID_IMAGES` (`3`), `BLUR_VAR_MIN` (`60.0`), `FACE_VERIFICATION_RELEASE_APPROVED` (`false` until calibrated)
- Upload & Limits: `MAX_VIDEO_MB` (`15`), `FRAME_MAX_SIDE` (`720`), `VERIFY_RATE_LIMIT_PER_MIN` (`10`)
- Debug: `SAVE_DEBUG_VIDEOS` (`false` in production), `DEBUG_VIDEO_DIR`

## 4. Initial Admin Setup

Use the backend CLI script (`backend\scripts\`) or existing admin seeding workflow to provision the first local Administrator account directly in SQLite. Never hardcode default passwords in source or docs.

## 5. Browser & Camera Setup

1. Open `http://localhost:8000` (use `localhost`, not a raw LAN IP without HTTPS, so WebRTC `getUserMedia` stays inside a secure context).
2. Allow **Camera** permission when prompted (microphone is never requested).
3. In `/admin/workstation`, click **Aktifkan Kiosk Browser Ini** and confirm **Logitech Terdeteksi** when the USB webcam is plugged in.

## 6. Database Backup Procedure

Stop the server first so SQLite WAL/locks flush cleanly:

```powershell
.\stop-workstation.ps1
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
New-Item -ItemType Directory -Force -Path ".\backups" | Out-Null
Copy-Item ".\backend\data\app.db" ".\backups\app_$stamp.db"
Get-FileHash ".\backups\app_$stamp.db" -Algorithm SHA256
```

Do not upload backups containing employee biometric embeddings to public repositories.

## 7. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Port 8000 is already in use` | Previous server still running | Run `.\stop-workstation.ps1`, then retry `.\start-workstation.ps1`. |
| `403 ORIGIN_FORBIDDEN` on `/workstation/activate` | Browser opened on unlisted port/host | Use `http://localhost:8000` or update `WORKSTATION_ALLOWED_ORIGINS`. |
| `403 RELEASE_GATE_LOCKED` | `FACE_VERIFICATION_RELEASE_APPROVED=false` | Expected safe default during dry-run; unlock only after calibration & sign-off. |
| Camera `busy` (`NotReadableError`) | Another app holds webcam (Zoom/Teams/OBS) | Close the competing app and click **Coba Lagi**. |
| Camera not switching to Logitech | Old USB device ID saved in `localStorage` | Click **Reset Pilihan** in `/admin/workstation`, then **Aktifkan / Deteksi Kamera**. |
| `429 RATE_LIMITED` on `/verify` | >10 unauthenticated kiosk verify requests/min | Wait 60 seconds for the sliding window to clear. |

## 8. Shutdown

```powershell
.\stop-workstation.ps1
```
