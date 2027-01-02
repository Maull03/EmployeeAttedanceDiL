# 08 — Known Limitations & Biometric Risk Disclosures

**Date:** 2027-01-02  
**Overall Release Status:** **`NO-GO (DRY-RUN)`** for operational biometric attendance; software workstation stabilized for local demonstration and handover.

## 1. Unresolved Critical Biometric Risk (`BUG-02` — High / P1)

- **Observed False Acceptance:** During a limited physical pilot (`subj_01` genuine `0.4173`, `unk_01` unknown `0.8931`), an unregistered live person passed active liveness and was accepted under `FACE_MATCH_THRESHOLD = 1.0`.
- **Root-Cause Contributors:** Permissive initial threshold (`1.0`), flat 5-pose nearest-neighbor matching, non-frontal fallback when zero frontal frames exist, single-frame consistency auto-pass, and reused identity threshold.
- **Safeguard Active:** `FACE_VERIFICATION_RELEASE_APPROVED` remains **`false`**; operational `dry_run=false` verification requests are blocked server-side with HTTP `403 RELEASE_GATE_LOCKED`.
- **Not Yet Calibrated:** Representative genuine/impostor distributions (`BIO-01`–`BIO-40` / full 168-trial matrix) were **not** collected, so no new threshold has been chosen or claimed.

## 2. Pending Physical Hardware Verification (`BUG-03` — Medium / P2)

- Target office camera **Logitech C270 HD WebCam** reports PnP status `Unknown` (disconnected on `2027-01-02`).
- Development checks used integrated camera presence, unit-mocked camera fallback tests, and headless Chrome/Edge CDP without fake camera streams.
- Live Logitech framing, USB replug, lighting response, and WebM/MP4 effective FPS must be verified physically at PT Hadi Scada Inovasindo.

## 3. Blocked QA & Biometric Trial Items

- **40/40 Biometric Trials (`BIO-01`–`BIO-40`):** `BLOCKED` pending 4 enrolled consenting employees (`SUB-01`–`04`), 2 unregistered human impostors (`IMP-01`, `IMP-02`), printed 4R/A4 photos (`S2`), secondary screen media (`S3`), lighting/distance setup (`50/70/100 cm`), and physical Logitech C270.
- **18/47 Black Box Cases (`BB-11`, `BB-18`–`23`, `BB-26`–`28`, `BB-31`–`36`, `BB-38`, `BB-39`):** `BLOCKED` on physical webcam/subjects or the `BUG-02` release gate.

## 4. Architectural & Operational Constraints

- **Single-Worker Requirement:** `ChallengeStore`, `EmbeddingCache`, and per-IP rate limiter live in process memory. Always run Uvicorn with `--workers 1` (`start-workstation.ps1` enforces this).
- **Localhost Secure Context:** WebRTC camera APIs (`getUserMedia`) require `localhost`, `127.0.0.1`, or HTTPS. Accessing over plain HTTP LAN IP disables camera access in Chrome/Edge.
- **No Cross-Employee Duplicate Face Check:** Enrollment validates image count, size, blur, and pose quality, but does not prevent accidentally enrolling the same human face under two employee records.
- **Browser Camera Identification:** Browsers expose device labels rather than USB VID/PID; automatic Logitech prioritization matches `/\b(logitech|logi)\b/i` and offers manual selection if needed.
- **Hidden Top Release Banner (`BUG-05`):** `SHOW_RELEASE_GATE_BANNERS = false` suppresses the UI warning banner by prior product preference; backend `403 RELEASE_GATE_LOCKED` remains enforced.
- **Check-Out Status Naming & Duration Rounding (`BUG-06`):** `classify_check_out` returns `"ON_TIME"` for `>= 15:30:00` (not `"NORMAL_DEPARTURE"`), and duration truncates seconds via integer floor (`// 60`). Both preserved to avoid breaking existing API/UI contracts.
