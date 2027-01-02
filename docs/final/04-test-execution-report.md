# 04 — Automated & Browser Test Execution Report

**Execution Date:** 2027-01-02 (`Asia/Jakarta`)  
**Branch:** `chore/final-project-handover`  
**Raw Log:** [test_execution.log](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/test_execution.log)

## 1. Summary Table

| Suite | Exact Command | Exit Code | Result |
|---|---|---:|---|
| Backend Lint | `.\.venv\Scripts\python.exe -m ruff check .` (in `backend/`) | `0` | All checks passed |
| Backend Unit & API Tests | `.\.venv\Scripts\python.exe -m pytest -v` (in `backend/`) | `0` | **105 passed**, 0 failed, 0 skipped (`81.29s`) |
| White Box Verification | `.\.venv\Scripts\python.exe scratch\verify_whitebox.py` | `0` | **18/18 PASS** (`WB-K01`–`K08`, `WB-W01`–`W04`, `WB-S01`–`S06`) |
| Frontend Typecheck | `npm run typecheck` (in `web/`) | `0` | 0 TypeScript errors |
| Frontend Lint | `npm run lint` (in `web/`) | `0` | 0 ESLint errors |
| Frontend Unit Tests | `npm test` (`vitest run` in `web/`) | `0` | **6 test files, 26 tests passed**, 0 failed |
| Frontend Production Build | `npm run build` (in `web/`) | `0` | Built `dist/assets/index-Cox9FmpM.js` (`411.17 kB`) in `5.96s` |
| PowerShell Script Syntax | `System.Management.Automation.Language.Parser::ParseFile` | `0` | `start-workstation.ps1`: 0 errors; `stop-workstation.ps1`: 0 errors |
| Live Browser E2E (Chrome 159 + Edge 159) | `node scratch\run_qa_e2e.mjs` against isolated FastAPI `:8021` | `0` | Edge smoke OK; **Black Box 29 PASS, 0 FAIL, 18 BLOCKED** (no fake camera stream) |
| Physical Biometric Trials (`BIO-01`–`40`) | Not executed (hardware/subjects unavailable) | N/A | **0 executed, 40 BLOCKED** |

## 2. Frontend Unit Test Breakdown (26 Tests)

- `src/__tests__/cameraAndRecorder.test.ts`: 9 tests PASS (Logitech selection priority, MIME negotiation, stale-ID `NotFoundError` & `OverconstrainedError` fallback, `audio: false` guarantee, `busy` / `permission_denied` mapping).
- `src/__tests__/faceRegistration.test.tsx`: 1 test PASS (`BUG-04` regression — confirmation modal opens without calling `DELETE`, `Batal` aborts safely, confirm triggers `DELETE` once).
- `src/__tests__/evaluationPage.test.tsx`: 1 test PASS (`BUG-01` regression — `experiment_matrix.complete` & `overall_accuracy_percent`).
- `src/__tests__/workstationUi.test.tsx`: 4 tests PASS.
- `src/__tests__/employeesCrud.test.tsx`: 4 tests PASS (CRUD + auto-ID `EMPxxx` + Detail/Edit).
- `src/__tests__/kioskRedesign.test.tsx`: 7 tests PASS (offline state, dry-run flow).

## 3. Attendance Schedule & WIB Boundary Verification

Executed via `classify_check_in` and `classify_check_out` (`Asia/Jakarta`, `08:00`–`15:30`):

| Check | Boundary Timestamp (WIB) | Actual Return | Expected | Status |
|---|---|---|---|---|
| `WB-W01` | `07:59:59` / `08:00:00` (check-in) | `ON_TIME` / `ON_TIME` | `ON_TIME` | PASS |
| `WB-W02` | `08:00:01` / `08:15:00` (check-in) | `LATE` / `LATE` | `LATE` | PASS |
| `WB-W03` | `15:18:10` / `15:29:59` (check-out) | `EARLY_DEPARTURE` / `EARLY_DEPARTURE` | `EARLY_DEPARTURE` | PASS |
| `WB-W04` | `15:30:00` / `15:36:02` (check-out) | `ON_TIME` / `ON_TIME` | `ON_TIME` | PASS |

> Note: Check-out target met (`>= 15:30:00`) returns `"ON_TIME"` in backend/frontend contracts rather than `"NORMAL_DEPARTURE"`. Preserved unchanged to avoid breaking API/UI/test compatibility.

## 4. Database & Template Integrity Checks

- `backend/data/app.db` SHA-256 unchanged: `9726FE31851B256B8B6C4B56C0B6BB720E1C7D8A9C996CD56E937B642E60CB84`
- `backend/data/face_accept_repro.db` SHA-256 unchanged: `FDEE99C20FBD34F7888F5FA2D4E018E9E8797E804734E146C3F6E4DD7711363D`
- `Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo.docx` (original blank template) SHA-256 unchanged: `0A7BC29E9FF8C0E6F25CD2E15ECCA26EB5DDDFC2BD0ED5326C8EDDC8E8957265`
- Disposable `backend/data/qa_execution.db` removed after E2E finished.
