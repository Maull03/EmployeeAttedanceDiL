# 04 — Frontend Integration & Contract Report (Phase 3.4)

**Project:** Aplikasi Absensi Karyawan Berbasis Face Recognition (YOLOv8 + MediaPipe Active Liveness + FaceNet 512-d)  
**Instansi:** PT Hadi Scada Inovasindo  
**Scope:** Task `3.4` — Full Frontend Synchronization & API Integration (`frontend/` ↔ `backend/`)

---

## 1. Frontend Route Inventory

| Route / File | Role | Backend Endpoints Consumed | Status |
|---|---|---|---|
| [index.tsx](../../frontend/src/app/index.tsx) | Kiosk Home (WIB clock, health dot, today summary, `Masuk`/`Pulang` toggle) | `GET /health`, `GET /attendance/today` | Synced & fixed |
| [scan.tsx](../../frontend/src/app/scan.tsx) | Kiosk Video Scan (camera permissions, countdown, 5s recording, result view) | `POST /attendance/challenge`, `POST /attendance/verify` | Synced & hardened |
| [_layout.tsx](../../frontend/src/app/_layout.tsx) | Root Layout (settings init, API client init, token/username restore, portrait lock) | — | Verified |
| [admin/login.tsx](../../frontend/src/app/admin/login.tsx) | Admin Login (`react-hook-form` + Zod) | `POST /auth/login` | Verified |
| [admin/_layout.tsx](../../frontend/src/app/admin/_layout.tsx) | Admin Stack Guard (redirects to `/admin/login` when `token === null`) | — | Verified |
| [admin/(tabs)/_layout.tsx](../../frontend/src/app/admin/(tabs)/_layout.tsx) | Admin Bottom Tabs (`Karyawan`, `Rekap`, `Evaluasi`, `Pengaturan`) | — | Verified |
| [admin/(tabs)/employees.tsx](../../frontend/src/app/admin/(tabs)/employees.tsx) | Employee Directory (search + `Aktif`/`Nonaktif`/`Semua` filter) | `GET /employees` | Synced & fixed |
| [admin/employees/new.tsx](../../frontend/src/app/admin/employees/new.tsx) | Create Employee | `POST /employees` | Verified |
| [admin/employees/[id].tsx](../../frontend/src/app/admin/employees/[id].tsx) | Employee Detail / Edit / Deactivate / Reactivate | `GET/PATCH/DELETE /employees/{id}` | Synced & fixed |
| [admin/employees/[id]/register-face.tsx](../../frontend/src/app/admin/employees/[id]/register-face.tsx) | 5-Pose Face Registration, Retake, Delete Face | `POST/DELETE /employees/{id}/face` | Verified |
| [admin/(tabs)/reports.tsx](../../frontend/src/app/admin/(tabs)/reports.tsx) | Monthly Rekap, Daily Modal, CSV Export & Share | `GET /reports/monthly`, `/reports/attendance`, `/reports/export.csv` | Synced & fixed |
| [admin/(tabs)/evaluation.tsx](../../frontend/src/app/admin/(tabs)/evaluation.tsx) | Test Mode Switch, Trial Config, Trial List, Delete, FAR/FRR Summary, CSV | `GET/DELETE /evaluation/trials`, `/evaluation/summary`, `/evaluation/export.csv` | Synced & fixed |
| [admin/(tabs)/settings.tsx](../../frontend/src/app/admin/(tabs)/settings.tsx) | Server URL, Device Key, Test Connection, Logout | `GET /health` | Synced & hardened |
| [explore.tsx](../../frontend/src/app/explore.tsx) | Unused Expo template route (left untouched per scope) | — | Template leftover |

---

## 2. API Contract Validation Summary

| Endpoint | Method | Auth Header | Request / Query Contract | Response Contract | Result |
|---|---|---|---|---|---|
| `/api/v1/health` | `GET` | None | — | `{status, models:{yolo,landmarks,facenet}, registered_employees}` | Exact match |
| `/api/v1/auth/login` | `POST` | None | `{username, password}` | `{access_token, token_type, expires_in}` | Exact match |
| `/api/v1/auth/me` | `GET` | `Authorization: Bearer` | — | `{id, username}` | Exact match |
| `/api/v1/employees` | `GET` | `Authorization: Bearer` | `?search=&active=` | `Employee[]` (`position` always string) | Exact match |
| `/api/v1/employees` | `POST` | `Authorization: Bearer` | `{employee_code, full_name, position?}` | `Employee` (`201`) | Exact match |
| `/api/v1/employees/{id}` | `GET`/`PATCH`/`DELETE` | `Authorization: Bearer` | `UpdateEmployeeRequest` (`is_active?`) | `Employee` | Exact match |
| `/api/v1/employees/{id}/face` | `POST` | `Authorization: Bearer` | Multipart `images[]`, `poses[]`, `replace` | `{registered, valid_count, results:[{pose,ok,reason?}]}` | Exact match |
| `/api/v1/employees/{id}/face` | `GET`/`DELETE` | `Authorization: Bearer` | — | `{count, updated_at, poses}` / `{deleted}` | Exact match |
| `/api/v1/attendance/challenge` | `POST` | `X-Device-Key` (+opt Bearer) | `{type, force_kind?}` | `{challenge_id, kind, sequence, instruction, window_seconds, expires_at}` | Exact match |
| `/api/v1/attendance/verify` | `POST` | `X-Device-Key` (+Bearer for trials) | Multipart `challenge_id`, `video`, opt `dry_run`, trial metadata | `{status, reason, message, employee, attendance, debug}` | Exact match |
| `/api/v1/attendance/today` | `GET` | `X-Device-Key` | — | `TodayAttendance[]` (active employees + today WIB status) | **Fixed FE** (`types.ts`, `attendance.ts`, `index.tsx`) |
| `/api/v1/reports/monthly` | `GET` | `Authorization: Bearer` | `?month=YYYY-MM` | `MonthlyReportItem[]` | Exact match |
| `/api/v1/reports/attendance` | `GET` | `Authorization: Bearer` | `?date_from=&date_to=&employee_id=` | `AttendanceReportItem[]` | Exact match |
| `/api/v1/reports/export.csv` | `GET` | `Authorization: Bearer` | `?month=YYYY-MM` | `text/csv; charset=utf-8` | Exact match |
| `/api/v1/evaluation/trials` | `GET` | `Authorization: Bearer` | `?scenario=` | `EvaluationTrial[]` | Exact match |
| `/api/v1/evaluation/trials/{id}` | `DELETE` | `Authorization: Bearer` | Path `{trial_id}` | `{deleted: true, id}` | Exact match |
| `/api/v1/evaluation/summary` | `GET` | `Authorization: Bearer` | — | `{target_per_scenario, scenarios:{REAL,PRINT,SCREEN}, breakdown}` | Exact match |
| `/api/v1/evaluation/export.csv` | `GET` | `Authorization: Bearer` | — | `text/csv; charset=utf-8` | Exact match |

Error contract across all endpoints verified as `{detail: string, code: string}` on `401`, `403` (`DEVICE_KEY_INVALID` never returns `401`), `404`, `409`, `413`, `415`, `422` (`VALIDATION_ERROR`), and `429`.

---

## 3. Fixed Frontend Integration Issues

1. **Today Attendance Array Contract & Kiosk Display (`types.ts`, `attendance.ts`, `index.tsx`):**
   - Updated `TodayAttendance` type to include `employee_id`, `full_name`, `employee_code`, `work_date`, `check_in_at`, `check_out_at`.
   - Changed `getTodayAttendance()` return type from `Promise<TodayAttendance>` to `Promise<TodayAttendance[]>`.
   - Wired `useQuery(['today-attendance'])` + `useFocusEffect` on `index.tsx` so the kiosk home screen displays live check-in/check-out counts (`Hari ini: X/Y masuk · Z pulang`).
2. **Inactive Employee Filter & Reactivation (`employees.tsx`, `EmployeeCard.tsx`, `employees/[id].tsx`):**
   - Replaced hardcoded `active: true` filter in `employees.tsx` with `Aktif | Nonaktif | Semua` filter chips wired to `getEmployees({ search, active })`.
   - Added `Nonaktif` badge in `EmployeeCard.tsx` for inactive employees.
   - Added `"✔ Aktifkan Kembali"` action button on `employees/[id].tsx` calling `PATCH /employees/{id}` with `{ is_active: true }`, plus `getErrorMessage` error alerts.
3. **Scan Cancellation Race Guard (`useScanMachine.ts`):**
   - Added `cancelledRef`, `recTimerRef`, and `activeCameraRef.current?.stopRecording()` handling in `cancel()` and `backToIdle()` so cancelling mid-countdown or mid-recording aborts pending async callbacks cleanly and never triggers an unintended upload.
4. **Device-TZ-Independent WIB Formatting (`lib/time.ts`, `reports.tsx`, `MonthPicker.tsx`, `evaluation.tsx`):**
   - Replaced local `Date.getHours()` / `new Date()` month helpers in `reports.tsx`, `MonthPicker.tsx`, and `evaluation.tsx` with pure UTC+7 helpers (`formatWIBClock`, `formatWIBShortDateTime`, `currentMonthWIB`) in `lib/time.ts`.
5. **Settings Save Validation & Cache Refresh (`settings.tsx`):**
   - Prevented saving blank `URL Server` / `Device Key` values and invalidated `['health']` and `['today-attendance']` queries after saving settings.

---

## 4. Module Verification Findings

- **Authentication:** Root `_layout.tsx` calls `initSettings()`, `initApiClient()`, and restores `auth_token` + `auth_username` from `SecureStore` into Zustand before mounting `Stack`. `AdminLayout` redirects to `/admin/login` whenever `token` is `null`. Axios `401` interceptor clears Zustand + SecureStore; `require_device_key` returns `403 DEVICE_KEY_INVALID` so bad kiosk device keys never wipe admin tokens.
- **Employee Management & Face Registration:** Supports create, edit, deactivate, filter inactive/all, reactivate, and 5-pose upload (`images`, `poses`, `replace=true`) with Indonesian pose labels echoed per index, failed-pose highlight/retake, delete-face, and `expo-file-system` temp file cleanup.
- **Attendance Workflow:** State machine runs `idle → requestingChallenge → preparing → recording → uploading → result`, submits challenge type via `challenge_id`, cleans up MP4 clip after upload/cancel, maps backend `reason` codes against `REASON_MESSAGES`, and displays employee name/WIB timestamp on acceptance.
- **Reports Integration:** Monthly list, daily detail modal (`work_date`, WIB `check_in_at`/`check_out_at`, `duration_minutes`), loading/empty/error states, and CSV download/share (`rekap_YYYY-MM.csv`) align with backend `/reports/*`.
- **Evaluation Integration:** `useTestModeStore` + `TrialConfigForm` set `dry_run: true`, `scenario`, `variant`, `lighting`, `distance_cm`, `subject_employee_id`, `note`, and `force_kind` strictly during Test Mode without mutating `attendance_records`. `SummaryTable` reads `REAL`/`PRINT`/`SCREEN` percentages safely without `null`.

---

## 5. Android Connectivity & Development Configuration

| Environment | Frontend `EXPO_PUBLIC_API_BASE_URL` / Settings URL | Backend Launch Command | Notes |
|---|---|---|---|
| **Local Backend** (host tests / browser) | `http://127.0.0.1:8000/api/v1` | `uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1` | Single worker mandatory for in-memory `ChallengeStore`. |
| **Android Emulator** | `http://10.0.2.2:8000/api/v1` | Same `--host 0.0.0.0 --port 8000 --workers 1` | `10.0.2.2` routes to host loopback on Android Emulator. |
| **Physical Android Device (LAN)** | `http://<LAPTOP-LAN-IP>:8000/api/v1` | Same `--host 0.0.0.0 --port 8000 --workers 1` | Same Wi-Fi/LAN; allow TCP port `8000` in Windows Firewall. Never use `localhost`. |

- **CORS:** `backend/app/core/config.py` defaults `CORS_ORIGINS=*` via FastAPI `CORSMiddleware` (tighten for non-dev environments).
- **Android Cleartext HTTP:** `frontend/app.json` enables `"usesCleartextTraffic": true` via `expo-build-properties` plugin, supporting `http://` LAN traffic during local testing.
- **Device Key:** `frontend/.env` sets `EXPO_PUBLIC_DEVICE_KEY` matching `backend/.env` `DEVICE_API_KEY`, and can also be updated at runtime in Admin Settings (`SecureStore`).

---

## 6. Test & Validation Results

| Check | Scope / Type | Command | Outcome |
|---|---|---|---|
| Frontend Unit Tests | WIB date/clock utils, `REASON_MESSAGES`, `getErrorMessage` | `node --test tests/frontend_helpers.test.mjs` | **3/3 passed** |
| Frontend TypeScript Check | Full strict typecheck (`tsconfig.json`) | `npx tsc --noEmit` | **Passed (0 errors)** |
| Frontend ESLint | `eslint-config-expo` + React Hooks/Compiler rules | `npx expo lint` | **Passed (0 errors)** |
| Backend Automated Suite | All unit, API, concurrency, evaluation, reports, FE contract E2E (`test_contract_fe.py`), and real-model health/rejection tests | `pytest -v` (unsandboxed) | **87 passed in 60.58s** |
| Backend Linter | Style & import hygiene across `backend/` | `ruff check .` | **All checks passed** |

---

## 7. Remaining Physical-Device Blockers (Phase 5)

The following items require building and running on a physical Android device and cannot be verified headless on this workstation:
1. Live camera video recording (`CameraView` `recordAsync`, `480p`, `mute: true`), audio/camera permissions on physical Android OS (`RECORD_AUDIO` behavior on `expo-camera`).
2. Portrait rotation/EXIF orientation of real MP4 clips & 5-pose JPEGs uploaded from the Android hardware camera to backend OpenCV/YOLOv8/MediaPipe.
3. Device-to-LAN latency and CPU timing under real Wi-Fi conditions, native file sharing UX (`expo-sharing`) for reports/evaluation CSVs, and empirical threshold calibration + 168-trial protocol execution.

