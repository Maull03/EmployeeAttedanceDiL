# 05 — Android Build Readiness & Galaxy A12 Smoke-Test Plan (Phase 5.2)

**Target Device:** Samsung Galaxy A12 (`SM-A125F`)  
**Scope:** Native Android build readiness, LAN connectivity verification, camera/audio permission verification, and 23-step manual physical-device smoke test (no official 168-trial run yet).

---

## 1. Detected Hardware, OS & Repository Baseline

### Physical Device (`adb -s RR8R400AA8E`)
- **Serial / Transport:** `RR8R400AA8E` (USB debugging authorized)
- **Manufacturer / Model:** `samsung` `SM-A125F` (product `a12nnxx`, device `a12`)
- **Android Version / API Level:** Android **12** (SDK **31**), ABI **`arm64-v8a`**
- **Storage (`/data/user/0`):** `110 GB` total, `98 GB` used, **`11 GB` free**
- **Camera Hardware (`dumpsys media.camera`):** `3` public cameras visible to API1 (`0` Back, `1` Front, `2` Front; HAL v3.5 active)
- **Pre-installed Expo Client:** `host.exp.exponent` (Expo Go **`58.0.5`**, `minSdk=29`, `targetSdk=36`) — matches `package.json` `expo: ~58.0.25`

### Host & Repository State
- **Git Branch / Commit:** `main` at `59b7f02` (`working tree clean` before Phase 5.2 camera fixes; `.env`, `backend/models/*`, `backend/data/*` untracked and ignored)
- **Node / Java:** Node **`v24.21.0`**, Java **`21.0.9`** LTS
- **Android Platform-Tools:** `adb.exe` installed via WinGet
- **Secrets Consistency Check:** `backend/.env` (`DEVICE_API_KEY`) == `frontend/.env` (`EXPO_PUBLIC_DEVICE_KEY`) verified `True` (`frontend/.env` `EXPO_PUBLIC_API_BASE_URL` currently set to placeholder `http://192.168.1.10:8000/api/v1`)

---

## 2. Build Prerequisites, Method & Artifact Status

### Host Prerequisite Audit
| Requirement | Detected Status | Notes |
|---|---|---|
| Node.js | **Available** (`v24.21.0`) | Matches Expo SDK 58 |
| Java JDK | **Available** (`21.0.9`) | Installed; RN/Expo Gradle typically targets JDK 17 (`JAVA_HOME` check recommended before local Gradle) |
| Android Platform-Tools (`adb`) | **Available** | USB connection & `SM-A125F` verified |
| Android SDK (`ANDROID_HOME` / `%LOCALAPPDATA%\Android\Sdk`) | **MISSING** | Required for `npx expo run:android` local APK compilation |
| `frontend/android` native project | **Not generated** | `expo prebuild` deferred until Android SDK installed |
| EAS CLI & `frontend/eas.json` | **MISSING** | Needed only if building APK remotely via Expo Application Services |
| Expo Go `58.0.5` on `SM-A125F` | **Available on phone** | Immediate JS/camera smoke-test runtime without local Android SDK |

### Build Result & Artifact Location
- **APK Build Status:** **BLOCKED (no `.apk` artifact produced yet)** because Android SDK (`ANDROID_HOME`) and `eas-cli`/`eas.json` are not installed on this workstation.
- **Safest Workflow Today:**
  1. **Option A — Immediate Smoke Test via Installed Expo Go (`58.0.5`):** Run Metro locally (`npx expo start --lan` or `adb reverse`), open on `SM-A125F`, update URL in app Settings (`Pengaturan`), and execute all 23 smoke-test checks.
  2. **Option B — Standalone Development Build APK (Required before final field evaluation / offline APK install):**
     - **Local Gradle APK (after installing Android Studio + SDK Platform 36 + Build-Tools):**
       ```powershell
       cd "d:\Coding\Project KP\EmployeeAttedanceDiL\frontend"
       $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
       npx expo prebuild --platform android
       npx expo run:android --device
       ```
       Output APK path once built: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.
     - **EAS Cloud Dev APK (no local Android SDK needed, requires Expo account):**
       ```powershell
       npm install -g eas-cli
       cd "d:\Coding\Project KP\EmployeeAttedanceDiL\frontend"
       eas login
       eas build:configure
       eas build --platform android --profile development
       ```

---

## 3. Camera & Audio Permission Fix Verified (Phase 5.2 Code Fix)

Inspection of `node_modules/expo-camera` (`CameraViewModule.kt`, `ExpoCameraView.kt`, `withCamera.ts`) identified a critical native bug before testing on `SM-A125F`:
- In `expo-camera ~58.0.14`, `mute` and `videoQuality` are **`<CameraView>` component props**, NOT `recordAsync(options)` keys.
- Native `ExpoCameraView.kt` throws `MissingPermissions(Manifest.permission.RECORD_AUDIO)` whenever `view.mute == false` and microphone permission was not requested.
- Fixed files:
  - `frontend/src/features/attendance/CameraFrame.tsx`: Added `videoQuality="480p"` and `mute` props directly to `<CameraView>`.
  - `frontend/src/features/attendance/useScanMachine.ts`: Removed invalid `@ts-expect-error` `videoQuality`/`mute` options from `cameraRef.current.recordAsync({ maxDuration: windowSeconds })`.
  - `frontend/app.json`: Added `"recordAudioAndroid": false` under the `expo-camera` plugin so future prebuilds omit `android.permission.RECORD_AUDIO` from `AndroidManifest.xml`.
- Verified with `node --test tests/frontend_helpers.test.mjs` (**3/3 passed**), `npx tsc --noEmit` (**0 errors**), and `npx expo lint` (**0 errors**).

---

## 4. Backend Startup & LAN Connectivity Setup

- **Detected Laptop Wi-Fi IPv4:** `172.19.29.81`
- **Detected Galaxy A12 Wi-Fi IPv4:** `172.19.27.36` (same `/16` subnet; campus/office APs may still isolate clients)
- **Windows Firewall State:** `Public Profile` = `ON` (`BlockInbound`), and no allow rule for TCP `8000` was present during audit.

### A. Start Backend (Single Worker Mandatory)
Run in PowerShell on laptop:
```powershell
cd "d:\Coding\Project KP\EmployeeAttedanceDiL\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
```
Verify locally:
```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/v1/health
```
Verified baseline output: `{"status":"ok","models":{"yolo":true,"landmarks":true,"facenet":true},"registered_employees":0}`.

*(If no admin exists in `backend/data/app.db`, create one test admin once: `.\.venv\Scripts\python.exe scripts\create_admin.py`.)*

### B. LAN Access & Firewall Options
1. **Option 1 — Direct Wi-Fi LAN (`http://172.19.29.81:8000/api/v1`):**
   - Allow inbound TCP port `8000` on Windows Firewall (elevated PowerShell):
     ```powershell
     New-NetFirewallRule -DisplayName "Attendance FastAPI 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow
     ```
   - Update `frontend/.env` `EXPO_PUBLIC_API_BASE_URL=http://172.19.29.81:8000/api/v1` OR change URL directly inside the app's **Admin → Pengaturan → URL Server** screen (saved in `SecureStore`).
2. **Option 2 — USB Tunnel Fallback (`adb reverse`, bypasses Wi-Fi AP isolation & Windows Firewall):**
   ```powershell
   adb -s RR8R400AA8E reverse tcp:8000 tcp:8000
   adb -s RR8R400AA8E reverse tcp:8081 tcp:8081
   ```
   Then set **URL Server** inside app Settings to `http://127.0.0.1:8000/api/v1` while USB-tethered (`127.0.0.1` inside phone routes cleanly over USB to laptop port `8000`).

### C. Launch Frontend via Expo Go on Galaxy A12
```powershell
cd "d:\Coding\Project KP\EmployeeAttedanceDiL\frontend"
$env:EXPO_NO_TELEMETRY="1"
npx expo start --lan
```
Scan QR / open from Expo Go `58.0.5` on `SM-A125F` (or press `a` while USB-connected).

---

## 5. Manual Physical-Device Smoke Test Checklist (23 Steps — Human Execution Required)

> Use **1 isolated test employee** only (e.g., `TEST001` — `"Uji Smoke"`). Do not execute 168 evaluation trials.

| # | Step & Action | Expected Result | Status |
|---|---|---|---|
| 1 | Open app on `SM-A125F` and set URL Server + Device Key (in Settings if needed) | Settings save cleanly without error | **PENDING (Human)** |
| 2 | Open Kiosk home screen | Clock shows WIB; status dot green (`Server terhubung`) | **PENDING (Human)** |
| 3 | Tap `Pengaturan` → `Tes Koneksi` | `/health` shows `yolo: ✔`, `landmarks: ✔`, `facenet: ✔` | **PENDING (Human)** |
| 4 | Tap `⚙ Admin` and login with test admin credentials | Navigates to Admin tabs; token restored across reload | **PENDING (Human)** |
| 5 | Create employee `TEST001` | Appears in active employees list | **PENDING (Human)** |
| 6 | Open `TEST001` → `Registrasi Wajah`, capture all 5 poses with front camera | Camera initializes portrait, captures 5 JPEGs, upload succeeds (`valid_count >= 3`) | **PENDING (Human)** |
| 7 | Confirm embeddings stored in DB (`SELECT count(*) FROM face_embeddings`) & employee card badge updates | Card shows `✔ Wajah terdaftar (5 sampel)` | **PENDING (Human)** |
| 8 | Return to Kiosk home screen | `Hari ini: 0/1 masuk · 0 pulang` visible | **PENDING (Human)** |
| 9 | Select `Masuk` → tap `Mulai Pindai` → verify challenge instruction renders clearly | Large high-contrast challenge text shown (`Silakan berkedip` or `Tolehkan kepala...`) | **PENDING (Human)** |
| 10 | Perform challenge while 5s countdown records | No `RECORD_AUDIO` permission error; recording stops cleanly at 0s | **PENDING (Human)** |
| 11 | Video uploads to `/attendance/verify` | Spinner shows `Memverifikasi…`, completes within 30s timeout | **PENDING (Human)** |
| 12 | Check verification response | Green accepted screen OR inspect reject reason if lighting/threshold needs calibration later | **PENDING (Human)** |
| 13 | Enable `Mode Pengujian` + `dry_run=true` (`REAL`) and run scan | Accepted/rejected result includes debug timings | **PENDING (Human)** |
| 14 | Inspect `attendance_records` table after `dry_run` | `attendance_records` count remains `0`; `verification_attempts` has `is_trial=1` | **PENDING (Human)** |
| 15 | Disable `Mode Pengujian`; perform 1 real `check_in` scan | Green `Absensi Berhasil` with `TEST001` name & WIB timestamp | **PENDING (Human)** |
| 16 | Verify DB `attendance_records` | 1 row with `work_date` (WIB) and non-null `check_in_at` | **PENDING (Human)** |
| 17 | Scan same test employee again for `check_in` | Red `Absensi Ditolak` with `ALREADY_CHECKED_IN` message (`employee` not leaked) | **PENDING (Human)** |
| 18 | Switch Kiosk toggle to `Pulang` and perform `check_out` scan | Green `Absensi Berhasil` for `Absen Pulang` | **PENDING (Human)** |
| 19 | Verify DB `attendance_records` | `check_out_at` populated on same `work_date` row | **PENDING (Human)** |
| 20 | Present a static phone/printed photo to front camera during scan | Red `Absensi Ditolak` with `LIVENESS_FAILED` | **PENDING (Human)** |
| 21 | Present an unregistered person's face performing correct challenge | Red `Absensi Ditolak` with `FACE_NOT_REGISTERED` | **PENDING (Human)** |
| 22 | Open Admin `Rekap` and `Evaluasi` tabs | Monthly list, daily modal, trial list, and summary render without crash | **PENDING (Human)** |
| 23 | Tap `↓ CSV` on Reports and Evaluation | CSV generated (`rekap_*.csv`, `evaluasi.csv`) and Android share sheet opens | **PENDING (Human)** |

---

## 6. Performance & Diagnostics Measurement Template

Record actual values observed from Galaxy A12 (`SM-A125F`) logs/responses (`debug.timings` in dev mode):

| Trial | Scenario | Resolution / Orientation | Duration (s) | File Size (MB) | Network + Upload (ms) | Decode (ms) | YOLO (ms) | Landmarks (ms) | FaceNet (ms) | Backend Total (ms) | Effective FPS | End-to-End Wait (ms) | Outcome / Code |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Check-in (`dry_run`) | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| 2 | Check-in (real) | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| 3 | Check-out (real) | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| 4 | Static photo spoof | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _N/A_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| 5 | Unregistered face | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |

---

## 7. Known Blockers

1. **No Local Android SDK / EAS CLI:** Standalone `.apk` compilation (`npx expo run:android` or `eas build`) cannot run until Android SDK (`ANDROID_HOME`) or `eas-cli` + Expo credentials are configured. Immediate smoke testing can proceed via Expo Go `58.0.5` already installed on `SM-A125F`.
2. **Windows Firewall & Placeholder LAN URL:** Windows Firewall `Public` profile blocks inbound TCP `8000` by default, and `frontend/.env` points to placeholder `192.168.1.10` rather than host Wi-Fi IP `172.19.29.81` (or `adb reverse` `127.0.0.1`).
3. **Human Interaction Required:** Physical front-camera capture, live liveness blinks/turns, spoof photo check, and native Android share sheet cannot be executed autonomously without human physical camera operation.
