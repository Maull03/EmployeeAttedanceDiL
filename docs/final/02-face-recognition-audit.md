# 02 — Face Recognition & False Acceptance Audit

**Audit Date:** 2027-01-02  
**Branch Reviewed:** `chore/final-project-handover` (production code) and `fix/face-recognition-false-acceptance` (`66a3460`, diagnostic reference)  
**Production Release Gate:** `FACE_VERIFICATION_RELEASE_APPROVED = false`  
**Configured Threshold:** `FACE_MATCH_THRESHOLD = 1.0` (unchanged)

## 1. Historical Pilot Observations (Limited Data — NOT a Calibration Set)

| Subject | Ground Truth | Liveness | Top-1 Distance | Top-2 Distance | Threshold | Decision (All 4 Diagnostic Strategies) |
|---|---|---|---:|---:|---:|---|
| `subj_01` | Genuine | Passed | `0.4173` | `1.0254` | `1.0` | Accepted (correct) |
| `unk_01` | Unknown | Passed | `0.8931` | `0.9590` | `1.0` | **Accepted (False Accept)** — 1 unique capture |

These two subjects represent a **limited pilot**, not a statistically representative dataset. They prove a **False Acceptance risk exists** at `threshold = 1.0`, but they cannot scientifically determine an optimal threshold (`FAR`/`FRR`/`EER`).

## 2. Ten-Point Pipeline Implementation Audit

| # | Audit Question | Code Location | Verified Finding |
|---|---|---|---|
| 1 | Does matching distinguish identities by nearest Euclidean distance? | `embedding_cache.py:45-61` | Yes. Computes `np.linalg.norm(matrix - query, axis=1)`, picks `argmin`, accepts strictly when `best_dist < threshold`. |
| 2 | Are enrollment pose embeddings mapped to the correct employee? | `employees.py:362-375` | Yes. Inserts `FaceEmbedding(employee_id=employee_id, embedding=emb_arr.tobytes(), pose=canonical_pose)`. |
| 3 | Are embeddings L2-normalized consistently? | `recognizer.py:66-73`, `matcher.py:65-68` | Yes. Both `FaceRecognizer.get_embedding()` and `match_embeddings()` L2-normalize to unit length (`float32`, 512-d). |
| 4 | Is preprocessing identical between enrollment and verification? | `recognizer.py:24-60` | Yes. Both call `FaceRecognizer.preprocess_face(img_rgb, box, margin=0.1)` → bilinear resize `160×160` → `(px - 127.5) / 128.0`. |
| 5 | Can frame selection introduce identity ambiguity? | `verification.py:92-135` | **Contributing risk:** `_select_frontal_frames` falls back to **all non-frontal observations** if zero frames satisfy `|yaw| <= FRONTAL_YAW_MAX_DEG` (`10°`). |
| 6 | Do multiple templates per employee affect ranking? | `embedding_cache.py:52-60` | **Contributing risk:** Flat nearest-neighbor over all 5 pose vectors maximizes chance an outlier pose matches an impostor closer than an employee centroid. |
| 7 | Is the intended distance metric used? | `embedding_cache.py:54`, `matcher.py:34` | Yes. Euclidean (L2) distance on L2-normalized FaceNet VGGFace2 embeddings. |
| 8 | Does cache invalidation run after enrollment/deletion/deactivation? | `employees.py:239,264,269,375,424` | Yes. `embedding_cache.refresh(db)` runs after soft delete, permanent delete, `is_active` toggle, enrollment commit, and face deletion. |
| 9 | Could the same face be linked to multiple employees? | `employees.py` | No server-side cross-employee duplicate-face check during enrollment; admin operator must ensure unique enrollment per employee. |
| 10 | Does evaluation reflect production matching decisions? | `attendance.py`, `verification.py` | Yes. Both operational verification and `dry_run=true` evaluation trials invoke the exact same `VerificationPipeline.verify_bytes()`. |

## 3. Additional Contributing Factors Identified

- **Single-frame consistency bypass (`matcher.py:29-30`):** When only 1 frontal observation is selected, `check_embedding_consistency` automatically returns `(True, 0.0)`.
- **Reused threshold (`matcher.py:48`):** `FACE_MATCH_THRESHOLD` (`1.0`) is reused for both cross-frame consistency and identity acceptance rather than separate calibrated bounds.
- **Permissive initial threshold (`config.py:52`):** `1.0` allows VGGFace2 distances up to `0.9999`, whereas the single pilot impostor scored `0.8931`.

## 4. Review of Four Diagnostic Strategies (`fix/face-recognition-false-acceptance`)

Located on branch `fix/face-recognition-false-acceptance` (`backend/app/services/matcher.py`):
- `flat_nearest`: Minimum Euclidean distance across all 5 pose templates per employee (matches current production logic).
- `front_only`: Minimum distance restricted to `pose == "front"` templates.
- `normalized_centroid`: Distance to L2-normalized mean vector of all poses per employee.
- `top2_pose_mean`: Mean of the 2 closest pose distances per employee.

All four strategies are implemented cleanly without mutating production decisions or exposing raw vectors. Under `threshold = 1.0`, **all four strategies accepted `unk_01`**, confirming threshold calibration (not just strategy choice) is mandatory.

## 5. Calibration Requirements & Release Recommendation

- **Threshold action taken:** **None** — `FACE_MATCH_THRESHOLD` remains `1.0`. No silent threshold tuning performed.
- **Release action taken:** `FACE_VERIFICATION_RELEASE_APPROVED` remains **`false`** (`NO-GO / DRY-RUN`).
- **Evidence required before calibration or production approval:**
  1. Complete `BIO-01`–`BIO-40` (minimum) and ideally the full 168-trial matrix using consenting real subjects (4–7 enrolled genuine, ≥2–5 distinct unregistered impostors) on the target **Logitech USB Webcam**.
  2. Separate genuine vs impostor score distributions across bright/dim lighting and 50/70/100 cm distances.
  3. Compute ROC / EER / FAR / FRR for all four matching strategies on independent captures (never reuse enrollment frames).
  4. Select threshold & strategy meeting company security tolerance, add regression tests, and obtain formal supervisor sign-off before flipping `FACE_VERIFICATION_RELEASE_APPROVED=true`.
