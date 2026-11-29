"""Active liveness detection: Eye Aspect Ratio (EAR) blink & solvePnP head-turn verification."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

import cv2
import numpy as np

# MediaPipe FaceLandmarker 468/478 landmark indices (outer-to-inner corners + lids)
RIGHT_EYE_INDICES = (33, 160, 158, 133, 153, 144)
LEFT_EYE_INDICES = (362, 385, 387, 263, 373, 380)

# 6-point canonical 3D facial model (image-space axes: X right, Y down, Z into camera)
_MODEL_POINTS_3D = np.array(
    [
        (0.0, 0.0, 0.0),          # Nose tip (1)
        (0.0, 330.0, 65.0),       # Chin (152)
        (-225.0, -170.0, 135.0),  # Subject right eye outer corner (33)
        (225.0, -170.0, 135.0),   # Subject left eye outer corner (263)
        (-150.0, 150.0, 125.0),   # Subject right mouth corner (61)
        (150.0, 150.0, 125.0),    # Subject left mouth corner (291)
    ],
    dtype=np.float64,
)
_PNP_LANDMARK_INDICES = (1, 152, 33, 263, 61, 291)


@dataclass(frozen=True)
class LivenessMetrics:
    """Aggregate, non-biometric summary statistics for a verification clip."""

    fps: float
    frames_total: int
    frames_with_face: int
    ear_min: float | None = None
    ear_max: float | None = None
    yaw_min: float | None = None
    yaw_max: float | None = None
    blink_count: int = 0


@dataclass(frozen=True)
class LivenessResult:
    """Outcome of active liveness evaluation."""

    passed: bool
    challenge_kind: Literal["blink", "turn"]
    events: list[dict[str, float | str]] = field(default_factory=list)
    reason: str | None = None
    metrics: LivenessMetrics = field(
        default_factory=lambda: LivenessMetrics(fps=0.0, frames_total=0, frames_with_face=0)
    )


def _eye_aspect_ratio(points_px: np.ndarray, indices: tuple[int, ...]) -> float | None:
    p1, p2, p3, p4, p5, p6 = (points_px[idx, :2] for idx in indices)
    horiz = float(np.linalg.norm(p1 - p4))
    if horiz <= 1e-6:
        return None
    vert1 = float(np.linalg.norm(p2 - p6))
    vert2 = float(np.linalg.norm(p3 - p5))
    return (vert1 + vert2) / (2.0 * horiz)


def compute_ear(points_px: np.ndarray) -> float | None:
    """Compute average Eye Aspect Ratio (EAR) using pixel coordinates."""
    if points_px is None or points_px.shape[0] <= max(LEFT_EYE_INDICES + RIGHT_EYE_INDICES):
        return None
    right_ear = _eye_aspect_ratio(points_px, RIGHT_EYE_INDICES)
    left_ear = _eye_aspect_ratio(points_px, LEFT_EYE_INDICES)
    if right_ear is None or left_ear is None:
        return None
    return (right_ear + left_ear) / 2.0


def detect_blinks(
    series: list[tuple[float, float | None]],
    threshold: float = 0.2,
    min_frames: int = 2,
    max_frames: int = 15,
    require_open_first: bool = True,
) -> list[float]:
    """Detect valid eye blinks (open -> closed for min..max frames -> open).

    Returns list of blink start timestamps in seconds.
    """
    events: list[float] = []
    run = 0
    start_t: float | None = None
    seen_open = not require_open_first

    for t, ear in series:
        if ear is None:
            run = 0
            start_t = None
            continue

        if ear < threshold:
            if not seen_open:
                continue
            if run == 0:
                start_t = t
            run += 1
        else:
            if min_frames <= run <= max_frames and start_t is not None:
                events.append(start_t)
            run = 0
            start_t = None
            seen_open = True

    return events


def _normalise_angle_90(deg: float) -> float:
    """Fold Euler angle into [-90, 90] degrees to avoid +-180 flip jumps."""
    wrapped = ((deg + 180.0) % 360.0) - 180.0
    if wrapped > 90.0:
        wrapped = 180.0 - wrapped
    elif wrapped < -90.0:
        wrapped = -180.0 - wrapped
    return float(wrapped)


def estimate_yaw_deg(
    points_px: np.ndarray,
    width: int,
    height: int,
    yaw_sign: int = 1,
) -> float | None:
    """Estimate head yaw in degrees via cv2.solvePnP; fallback to nose-cheek ratio.

    Convention after applying yaw_sign:
      positive = user turns to their right
      negative = user turns to their left
    """
    if points_px is None or width <= 0 or height <= 0:
        return None
    if points_px.shape[0] <= 454:
        return None

    image_points = np.array(
        [points_px[idx, :2] for idx in _PNP_LANDMARK_INDICES],
        dtype=np.float64,
    )
    focal = float(width)
    camera_matrix = np.array(
        [
            [focal, 0.0, width / 2.0],
            [0.0, focal, height / 2.0],
            [0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    dist_coeffs = np.zeros((4, 1), dtype=np.float64)

    sign = -1 if yaw_sign < 0 else 1

    success, rvec, _ = cv2.solvePnP(
        _MODEL_POINTS_3D,
        image_points,
        camera_matrix,
        dist_coeffs,
        flags=cv2.SOLVEPNP_ITERATIVE,
    )
    if success:
        rmat, _ = cv2.Rodrigues(rvec)
        angles, *_ = cv2.RQDecomp3x3(rmat)
        raw_yaw = _normalise_angle_90(float(angles[1]))
        return float(sign * raw_yaw)

    # Geometric fallback using nose tip (1) relative to left/right cheek edges (234, 454)
    left_x = float(points_px[234, 0])
    right_x = float(points_px[454, 0])
    nose_x = float(points_px[1, 0])
    span = right_x - left_x
    if abs(span) <= 1e-6:
        return None
    mid = (left_x + right_x) / 2.0
    ratio = (nose_x - mid) / (span / 2.0)
    return float(sign * np.clip(ratio * 45.0, -90.0, 90.0))


def detect_turn_sequence(
    yaw_series: list[tuple[float, float | None]],
    sequence: tuple[str, str] | list[str],
    threshold_deg: float = 25.0,
    window_seconds: float = 5.0,
    min_consecutive: int = 2,
) -> list[dict[str, float | str]]:
    """Detect ordered two-step head turn sequence (e.g. ['left', 'right']).

    Returns matched step events [{direction, time_s, yaw_deg}] or empty list if incomplete.
    """
    if len(sequence) != 2:
        return []

    first_dir, second_dir = sequence[0], sequence[1]
    events: list[dict[str, float | str]] = []

    def _matches(direction: str, yaw: float) -> bool:
        if direction == "left":
            return yaw <= -threshold_deg
        if direction == "right":
            return yaw >= threshold_deg
        return False

    stage = 0
    consec = 0
    for t, yaw in yaw_series:
        if t > window_seconds:
            break
        if yaw is None:
            consec = 0
            continue

        target = first_dir if stage == 0 else second_dir
        if _matches(target, yaw):
            consec += 1
            if consec >= min_consecutive:
                events.append({"direction": target, "time_s": round(t, 3), "yaw_deg": round(yaw, 2)})
                stage += 1
                consec = 0
                if stage == 2:
                    return events
        else:
            consec = 0

    return []


def evaluate_liveness(
    *,
    challenge_kind: Literal["blink", "turn"],
    sequence: tuple[str, str] | list[str] | None,
    ear_series: list[tuple[float, float | None]],
    yaw_series: list[tuple[float, float | None]],
    fps: float,
    window_seconds: float = 5.0,
    window_tolerance_seconds: float = 0.3,
    ear_threshold: float = 0.2,
    ear_min_frames: int = 2,
    ear_max_frames: int = 15,
    yaw_threshold_deg: float = 25.0,
    min_face_frame_ratio: float = 0.4,
    turn_min_consecutive: int = 2,
) -> LivenessResult:
    """Evaluate active liveness challenge over extracted EAR and yaw time series."""
    frames_total = max(len(ear_series), len(yaw_series))
    valid_ears = [e for _, e in ear_series if e is not None]
    valid_yaws = [y for _, y in yaw_series if y is not None]
    frames_with_face = max(len(valid_ears), len(valid_yaws))

    blinks = detect_blinks(
        ear_series,
        threshold=ear_threshold,
        min_frames=ear_min_frames,
        max_frames=ear_max_frames,
    )

    metrics = LivenessMetrics(
        fps=round(fps, 2),
        frames_total=frames_total,
        frames_with_face=frames_with_face,
        ear_min=round(min(valid_ears), 4) if valid_ears else None,
        ear_max=round(max(valid_ears), 4) if valid_ears else None,
        yaw_min=round(min(valid_yaws), 2) if valid_yaws else None,
        yaw_max=round(max(valid_yaws), 2) if valid_yaws else None,
        blink_count=len(blinks),
    )

    if frames_total == 0 or (frames_with_face / frames_total) < min_face_frame_ratio:
        return LivenessResult(
            passed=False,
            challenge_kind=challenge_kind,
            reason="INSUFFICIENT_FACE_FRAMES",
            metrics=metrics,
        )

    effective_window = window_seconds + window_tolerance_seconds

    if challenge_kind == "blink":
        in_window = [t for t in blinks if t <= effective_window]
        if in_window:
            return LivenessResult(
                passed=True,
                challenge_kind="blink",
                events=[{"direction": "blink", "time_s": round(t, 3)} for t in in_window],
                metrics=metrics,
            )
        return LivenessResult(
            passed=False,
            challenge_kind="blink",
            reason="NO_BLINK_DETECTED",
            metrics=metrics,
        )

    if challenge_kind == "turn":
        if not sequence or len(sequence) != 2:
            return LivenessResult(
                passed=False,
                challenge_kind="turn",
                reason="INVALID_CHALLENGE_SEQUENCE",
                metrics=metrics,
            )
        turn_events = detect_turn_sequence(
            yaw_series,
            sequence=sequence,
            threshold_deg=yaw_threshold_deg,
            window_seconds=effective_window,
            min_consecutive=turn_min_consecutive,
        )
        if len(turn_events) == 2:
            return LivenessResult(
                passed=True,
                challenge_kind="turn",
                events=turn_events,
                metrics=metrics,
            )
        return LivenessResult(
            passed=False,
            challenge_kind="turn",
            reason="TURN_SEQUENCE_NOT_COMPLETED",
            metrics=metrics,
        )

    return LivenessResult(
        passed=False,
        challenge_kind=challenge_kind,
        reason="UNSUPPORTED_CHALLENGE_KIND",
        metrics=metrics,
    )

