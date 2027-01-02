# 05 — QA Execution Summary (Reconciled 105 Items)

**Populated QA Document:** [Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo_.docx](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo_.docx) (21 pages, `793,760` bytes)  
**Original Blank Template (Preserved Untouched):** [Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo.docx](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo.docx)  
**Re-verification Date:** 2027-01-02 (`Asia/Jakarta`)  
**Release Decision:** **`NO-GO (DRY-RUN)`** (`FACE_VERIFICATION_RELEASE_APPROVED=false`)

## 1. Reconciled 105-Item QA Totals

| Test Group | Total | PASS | FAIL | BLOCKED | PENDING | Technical Exclusion | Notes |
|---|---:|---:|---:|---:|---:|---:|---|
| Black Box (Modules A–H) | 47 | 29 | 0 | 18 | 0 | — | Live Chrome 159 CDP + API + isolated QA DB (`Edge 159` smoke OK) |
| White Box — Kiosk Basis Paths (`WB-K01`–`K08`) | 8 | 8 | 0 | 0 | 0 | — | `WB-K08` via in-memory monkeypatch only |
| White Box — WIB Schedule (`WB-W01`–`W04`) | 4 | 4 | 0 | 0 | 0 | — | Exact boundary calls |
| White Box — Security Audits (`WB-S01`–`S06`) | 6 | 6 | 0 | 0 | 0 | — | JWT, cookie, single-worker, soft delete, tmp cleanup, CSV |
| Biometric Evaluation (`BIO-01`–`BIO-40`) | 40 | 0 | 0 | 40 | 0 | 0 | Blocked on physical subjects, attack media, lighting, & `Logi C270` |
| **GRAND TOTAL** | **105** | **47** | **0** | **58** | **0** | **0** | Zero fabricated PASS or biometric values |

> Note: Biometric metrics (`FAR`, `FRR`, `ARR`, `Accuracy`, `EER`) are **`N/A`** because `0/40` physical trials have been executed. Historical pilot observations (`subj_01: 0.4173`, `unk_01: 0.8931`) are recorded exclusively under `BUG-02` and Table `T[19]` notes, never in `BIO-01`–`40`.

## 2. Defect Log (`BUG-01`–`BUG-06`)

| ID | Ref. | Severity / Prio | Status | Summary & Evidence |
|---|---|---|---|---|
| `BUG-01` | `BB-45` | Medium / P2 | **FIXED (Verified 27/12/2026 & 02/01/2027)** | Evaluation JSON mapping fixed in `EvaluationPage.tsx` + `types.ts`; live Chrome (`SS_BB-45.png`) matches API & CSV. |
| `BUG-02` | `BB-38`, `S4` | **High (Blocker) / P1** | **OPEN (Dry-Run)** | `FACE_VERIFICATION_RELEASE_APPROVED=false`; pilot `unk_01` (`0.8931`) accepted under `threshold=1.0`. Calibration dataset required. |
| `BUG-03` | `BB-11`, Bio | Medium / P2 | **PENDING (BLOCKED)** | `Logi C270 HD WebCam` PnP status `Unknown` (disconnected on `2027-01-02`). |
| `BUG-04` | `BB-24` | Low / P3 | **FIXED (Verified 02/01/2027)** | Confirmation modal added before `DELETE /employees/{id}/face` (`role="dialog"`); verified via `faceRegistration.test.tsx` & live Chrome (`SS_BB-24_modal.png`, `SS_BB-24.png`). |
| `BUG-05` | `BB-38` | Low / P3 | **OPEN (Info / Intentional)** | `SHOW_RELEASE_GATE_BANNERS=false` hides top warning banner; backend still enforces HTTP `403 RELEASE_GATE_LOCKED`. |
| `BUG-06` | `WB-K07/K08`, `BB-42` | Low / P3 | **OPEN (Info Dok.)** | Fail-fast release gate/dry-run order stricter than Gambar 3.1; `classify_check_out` returns `ON_TIME`; duration floors seconds (`463m` = `7j 43m`). |

## 3. Machine-Readable Evidence Files

- [execution_summary.json](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/execution_summary.json)
- [black_box_results.csv](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/black_box_results.csv)
- [white_box_results.csv](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/white_box_results.csv)
- [biometric_results.csv](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/biometric_results.csv)
- [test_execution.log](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/test_execution.log)

## 4. Sign-Off Status

Table `T[25]` (Page 21) remains **unsigned** (`Belum ditandatangani — menunggu review`). No human signatures were fabricated.
