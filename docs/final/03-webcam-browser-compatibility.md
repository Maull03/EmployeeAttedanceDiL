# 03 — Webcam & Browser Compatibility Assessment

**Assessment Date:** 2027-01-02  
**Host OS:** Microsoft Windows 11 Pro `10.0.26300 Build 26300`

## 1. Browser Compatibility Matrix

| Browser | Version Verified | SPA & API Smoke | Permissions / Secure Context | Video-Only (`audio: false`) | Physical Logitech C270 |
|---|---|---|---|---|---|
| Google Chrome | `159.0.8154.110` | **PASS** (full E2E CDP suite) | `http://localhost:8000` / `127.0.0.1` secure context | Verified in code + unit tests + UI (`Tanpa Mikrofon`) | **BLOCKED** (hardware disconnected) |
| Microsoft Edge | `159.0.4402.55` | **PASS** (SPA load & server connection check) | `http://localhost:8000` / `127.0.0.1` secure context | Same WebRTC / MediaRecorder stack | **BLOCKED** (hardware disconnected) |

## 2. Detected PnP Camera Hardware (2027-01-02)

| PnP Status | Class | Friendly Name | Notes |
|---|---|---|---|
| `OK` | Camera | `USB Camera` | Integrated laptop webcam (development unit) |
| `OK` | Camera | `Sony Camera (Imaging Edge)` | Virtual camera driver |
| **`Unknown`** | Camera | **`Logi C270 HD WebCam`** | Previously installed; **physically disconnected** during QA |

> Note: Physical Logitech C270 verification (`BB-11` and `BIO-01`–`BIO-40`) is **BLOCKED**, never marked PASS.

## 3. Implementation Audit (`web/src/features/camera/`)

- **Video-only enforcement:** `useWorkstationCamera.ts` always calls `getUserMedia({ video: ..., audio: false })`. `mediaRecorder.ts` constructs `new MediaStream(stream.getVideoTracks())` so microphone permission is never requested.
- **Automatic Logitech prioritization (`cameraManager.ts`):**
  1. Saved `localStorage` device ID (`workstation_preferred_camera_id`) if still connected.
  2. Detected Logitech/Logi USB webcam (if multiple Logitech cameras are connected, exposes switcher UI).
  3. Default available `videoinput` fallback.
  - Note: Browser WebRTC APIs expose human-readable `MediaDeviceInfo.label` rather than USB VID/PID (`046D:0825`). Operators can always override selection manually in Kiosk or Workstation Settings without editing code.
- **Disconnect / reconnect handling:** Listens to both `videoTrack.addEventListener('ended')` and `navigator.mediaDevices.addEventListener('devicechange')`; transitions to `disconnected` and attempts automatic re-open on reconnect.
- **Error mapping:**
  - `NotAllowedError` / `PermissionDeniedError` → `permission_denied` (user-facing Chrome/Edge address-bar guidance).
  - `NotReadableError` / `TrackStartError` → `busy` (camera held by another app).
  - `NotFoundError` / `OverconstrainedError` → `unavailable` (after fallback attempts fail).
- **Bug fixed on 2027-01-02 (`CAM-01`):** Previously, a stale saved USB `deviceId` throwing `NotFoundError` or a webcam rejecting `640×480 / min 15fps` (`OverconstrainedError`) aborted camera startup immediately. `useWorkstationCamera.ts` now retries without the stale `deviceId` and falls back to `{ video: true, audio: false }` while never enabling audio. Covered by `web/src/__tests__/cameraAndRecorder.test.ts` (9 tests PASS).
- **MIME negotiation (`mediaRecorder.ts`):** Probes `video/webm;codecs=vp8` → `video/webm;codecs=vp9` → `video/webm` → `video/mp4`, matching file extension to actual container so backend OpenCV decoding matches accurately.
- **Cleanup:** `stopMediaStream()` stops every track on unmount, tab hide (`visibilitychange`), camera switch, and cancel.

## 4. Remaining Physical Hardware Tests (Office PC)

1. Plug **Logitech C270 HD WebCam** into Windows office PC USB port; confirm `Status = OK` in Device Manager / `Get-PnpDevice -Class Camera`.
2. Open `http://localhost:8000/admin/workstation` in Chrome and Edge; confirm label detected, live preview sharp, zero audio indicator in browser tab.
3. Unplug and replug USB camera while preview active; confirm `disconnected` state transitions cleanly back to `ready`.
4. Confirm 5-second WebM/MP4 recording uploads cleanly and triggers OpenCV decode with effective FPS >= target.
