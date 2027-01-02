# 01 — Repository & Architecture Audit

**Project:** Employee Attendance System (Local Web-Based Workstation)  
**Institution:** PT Hadi Scada Inovasindo  
**Audit Date:** 2027-01-02 (`Asia/Jakarta`)  
**Git Branch:** `chore/final-project-handover` (HEAD `5346b37`, base `main` `0706ced`)

## 1. Scope & Inventory

### Backend (`backend/`)
- **Entrypoint & Serving:** `app/main.py` (FastAPI + Uvicorn single worker `--workers 1`), serves REST API under `/api/v1` and built React SPA from `web/dist` with SPA fallback precedence.
- **API Routers (`backend/app/api/v1/`):**
  - `health.py`: `/api/v1/health` (model load flags, release gate state, work schedule).
  - `auth.py`: `/api/v1/auth/login`, `/api/v1/auth/me` (bcrypt + HS256 JWT, `480` min TTL).
  - `workstation.py`: `/api/v1/workstation/status`, `/activate`, `/revoke`, `/sessions` (`kiosk_session` cookie: `HttpOnly`, `SameSite=Strict`, `path=/api/v1`, `12` hour TTL, SHA-256 token hash in SQLite).
  - `employees.py`: Admin CRUD, auto-ID `EMPxxx` (`generate_next_employee_code`), soft/permanent delete, 5-pose enrollment (`POST/GET/DELETE /employees/{id}/face`).
  - `attendance.py`: `/challenge`, `/verify` (non-blocking `run_in_threadpool`, IP rate limit `10/min`, bounded upload `15 MB`, fail-fast release gate), `/today`.
  - `reports.py`: `/attendance`, `/monthly`, `/export.csv` (UTF-8, formula injection sanitization).
  - `evaluation.py`: `/trials`, `/trials/{id}`, `/summary`, `/export.csv` (168-trial matrix tracking).
  - `dev.py`: dev-only diagnostic endpoints (blocked outside `APP_ENV=dev`).
- **Core AI & Business Services (`backend/app/services/`):** `detector.py` (YOLOv8 Face), `landmarks.py` (MediaPipe FaceLandmarker), `liveness.py` (EAR blink + solvePnP yaw turn), `recognizer.py` (FaceNet InceptionResnetV1 VGGFace2, 512-d L2-normalized), `embedding_cache.py` (in-memory matrix filtered by `Employee.is_active == True`), `matcher.py` (pairwise consistency + Euclidean nearest neighbor), `challenge.py` (in-memory single-use TTL `30s`), `video.py` (OpenCV decode, WebM/MP4, guaranteed temp file cleanup), `verification.py`, `attendance_service.py`, `report_service.py`, `evaluation_service.py`.
- **Database (`backend/data/`):** SQLite + SQLAlchemy (`app.db` intact, SHA-256 `9726FE31851B256B8B6C4B56C0B6BB720E1C7D8A9C996CD56E937B642E60CB84`; `face_accept_repro.db` intact, SHA-256 `FDEE99C20FBD34F7888F5FA2D4E018E9E8797E804734E146C3F6E4DD7711363D`).
- **Model Assets (`backend/models/`):** `model.pt` (`6,247,065` bytes), `face_landmarker.task` (`3,758,596` bytes), FaceNet VGGFace2 cached via `facenet-pytorch`.

### Frontend (`web/`)
- **Stack:** React 19, TypeScript 5.7, Vite 6.4, React Router 7, Zustand 5, TanStack Query 5, Lucide Icons.
- **Pages (`web/src/pages/`):** `KioskPage.tsx`, `LoginPage.tsx`, `DashboardPage.tsx`, `EmployeesPage.tsx`, `FaceRegistrationPage.tsx`, `AttendanceHistoryPage.tsx`, `ReportsPage.tsx`, `EvaluationPage.tsx`, `WorkstationSettingsPage.tsx`.
- **Camera Module (`web/src/features/camera/`):** `cameraManager.ts`, `useWorkstationCamera.ts`, `mediaRecorder.ts`.
- **Legacy Mobile (`frontend/`):** Preserved for reference; not the primary delivery target.

### Infrastructure
- `start-workstation.ps1` & `stop-workstation.ps1`: AST parse clean (`0` syntax errors). Starts single-worker Uvicorn on `127.0.0.1:8000`, polls `/api/v1/health`, launches Chrome/Edge. Stop script checks process command line matches `uvicorn|app\.main:app` before stopping.
- Runtime verified: Python `3.12.16`, Node `v24.21.0`, npm `12.2.2`, Chrome `159.0.8154.110`, Edge `159.0.4402.55`.

## 2. Severity-Ranked Findings

| ID | Severity | Affected Files | Finding | Status / Resolution |
|---|---|---|---|---|
| `BUG-02` | **High (Blocker / P1)** | `backend/app/core/config.py`, `backend/app/services/matcher.py` | `FACE_VERIFICATION_RELEASE_APPROVED=false`; historical pilot showed unknown live subject accepted (`0.8931 < 1.0`). | **OPEN** — Threshold preserved (`1.0`); release gate remains locked pending calibrated S1/S4 dataset. See `02-face-recognition-audit.md`. |
| `BUG-03` | Medium (P2) | Office workstation hardware | Physical `Logi C270 HD WebCam` reports PnP status `Unknown` (disconnected during QA). | **PENDING / BLOCKED** — Code ready; physical office verification required. |
| `BUG-01` | Medium (P2) | `web/src/pages/EvaluationPage.tsx`, `web/src/api/types.ts` | Prior JSON property mismatch (`overall.matrix_complete` vs `breakdown.experiment_matrix.complete`, `accuracy_percent` vs `overall_accuracy_percent`). | **FIXED & VERIFIED** — Live Chrome E2E (`SS_BB-45.png`) matches `/api/v1/evaluation/summary` & CSV; unit regression test in `evaluationPage.test.tsx`. |
| `BUG-04` | Low (P3) | `web/src/pages/FaceRegistrationPage.tsx` | Clicking `Hapus (5)` deleted all employee face embeddings immediately without confirmation dialog. | **FIXED & VERIFIED (2027-01-02)** — Added accessible confirmation modal (`role="dialog"`), `faceRegistration.test.tsx`, and live Chrome E2E (`SS_BB-24_modal.png`, `SS_BB-24.png`). |
| `CAM-01` | Low (P3) | `web/src/features/camera/useWorkstationCamera.ts` | Stale saved USB `deviceId` throwing `NotFoundError` or camera rejecting `640×480 / min 15fps` (`OverconstrainedError`) did not fall back to generic `{ video: true, audio: false }`. | **FIXED & VERIFIED (2027-01-02)** — Added fallback chain (still strictly `audio: false`) + unit tests in `cameraAndRecorder.test.ts`. |
| `BUG-05` | Low (P3 / Info) | `web/src/components/ReleaseGateBanner.tsx` | `SHOW_RELEASE_GATE_BANNERS = false` intentionally hides top warning banner per prior user request while backend still enforces HTTP `403 RELEASE_GATE_LOCKED`. | **OPEN (Intentional Config)** — Re-enable before formal production audit if visible banner required. |
| `BUG-06` | Low (P3 / Doc) | `backend/app/api/v1/attendance.py`, `backend/app/services/attendance_service.py`, `backend/app/services/report_service.py` | 1) `classify_check_out` returns `"ON_TIME"` for `>= 15:30:00` (contract terminology in prompt mentions `NORMAL_DEPARTURE`). Kept `"ON_TIME"` to preserve API/UI/test contracts. 2) `attendance.py` checks release gate fail-fast (line 414) and returns `dry_run` (line 610) before daily anti-duplication (line 646) — stricter/safer than conceptual flow graph Gambar 3.1. 3) Duration `07:52:14–15:36:02` = `463m 48s` displays `7j 43m` (`// 60` integer floor). | **OPEN (Doc Alignment)** — Documented truthfully; no breaking contract change made. |

## 3. Cleanliness & Security Check

- Zero broken imports, zero TypeScript errors, zero ESLint errors, zero Ruff errors.
- Zero hardcoded `JWT_SECRET`, `DEVICE_API_KEY`, or `.env` values in `web/dist/assets/index-Cox9FmpM.js`.
- `.env` excluded by `.gitignore`; `backend/data/qa_execution.db*` and `artifacts/qa/evidence/` ignored.
- Temporary files cleaned after every verification run; operational database untouched.
