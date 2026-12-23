"""Development-only calibration endpoints (disabled when APP_ENV != 'dev')."""
from __future__ import annotations

import time

from fastapi import APIRouter, File, Request, UploadFile

from app.core.config import settings
from app.core.errors import AppError
from app.services.landmarks import landmarks_consistent_with_boxes
from app.services.liveness import (
    compute_ear,
    detect_blinks,
    detect_turn_sequence,
    estimate_yaw_deg,
)
from app.services.video import (
    VideoValidationError,
    decode_video,
    infer_video_suffix,
    temporary_video_file,
    validate_video_upload,
)

router = APIRouter(prefix="/dev", tags=["dev"])


@router.post("/analyze-video")
def analyze_video(request: Request, video: UploadFile = File(...)) -> dict:
    """Return per-frame EAR, yaw, and timing stats for threshold calibration (dev only)."""
    if settings.APP_ENV.lower() != "dev":
        raise AppError(404, "NOT_FOUND", "Endpoint hanya tersedia pada mode pengembangan.")

    detector = getattr(request.app.state, "detector", None)
    landmark_extractor = getattr(request.app.state, "landmark_extractor", None)
    if detector is None or landmark_extractor is None:
        raise AppError(503, "INTERNAL_ERROR", "Model YOLO atau FaceLandmarker belum siap.")

    raw = video.file.read()
    try:
        validate_video_upload(
            video.filename,
            video.content_type,
            len(raw),
            max_video_mb=settings.MAX_VIDEO_MB,
        )
        t0 = time.perf_counter()
        video_suffix = infer_video_suffix(video.filename, video.content_type)
        with temporary_video_file(raw, suffix=video_suffix, max_video_mb=settings.MAX_VIDEO_MB) as tmp:
            decoded = decode_video(
                tmp,
                max_duration_s=settings.LIVENESS_WINDOW_SECONDS + settings.WINDOW_TOLERANCE_SECONDS,
                max_side=settings.FRAME_MAX_SIDE,
            )
    except VideoValidationError as exc:
        raise AppError(exc.status_code, exc.code, exc.detail) from exc

    stride = max(1, int(settings.YOLO_STRIDE))
    boxes_by_idx = {}
    sampled_indices = list(range(0, len(decoded.frames), stride))
    for idx in sampled_indices:
        boxes_by_idx[idx] = detector.detect(decoded.frames[idx].rgb)

    series_out: list[dict] = []
    ear_series: list[tuple[float, float | None]] = []
    yaw_series: list[tuple[float, float | None]] = []

    for idx, frame in enumerate(decoded.frames):
        nearest_idx = min(sampled_indices, key=lambda s_idx: abs(s_idx - idx))
        boxes = boxes_by_idx.get(nearest_idx, [])
        lm = landmark_extractor.extract(frame.rgb) if boxes else None
        matched_box = landmarks_consistent_with_boxes(lm, boxes)

        if lm is not None and matched_box is not None:
            ear = compute_ear(lm.points_px)
            yaw = estimate_yaw_deg(
                lm.points_px,
                lm.width,
                lm.height,
                yaw_sign=settings.YAW_SIGN,
            )
            face_found = True
        else:
            ear = None
            yaw = None
            face_found = False

        ear_series.append((frame.timestamp_s, ear))
        yaw_series.append((frame.timestamp_s, yaw))
        series_out.append(
            {
                "t": round(frame.timestamp_s, 3),
                "ear": round(ear, 4) if ear is not None else None,
                "yaw_deg": round(yaw, 2) if yaw is not None else None,
                "face_found": face_found,
            }
        )

    total_ms = int((time.perf_counter() - t0) * 1000)
    blinks = detect_blinks(
        ear_series,
        threshold=settings.EAR_THRESHOLD,
        min_frames=settings.EAR_MIN_FRAMES,
        max_frames=settings.EAR_MAX_FRAMES,
    )
    turn_lr = detect_turn_sequence(
        yaw_series,
        sequence=("left", "right"),
        threshold_deg=settings.YAW_THRESHOLD_DEG,
        window_seconds=settings.LIVENESS_WINDOW_SECONDS + settings.WINDOW_TOLERANCE_SECONDS,
    )
    turn_rl = detect_turn_sequence(
        yaw_series,
        sequence=("right", "left"),
        threshold_deg=settings.YAW_THRESHOLD_DEG,
        window_seconds=settings.LIVENESS_WINDOW_SECONDS + settings.WINDOW_TOLERANCE_SECONDS,
    )

    return {
        "fps": round(decoded.fps, 2),
        "duration_s": round(decoded.duration_s, 3),
        "resolution": f"{decoded.width}x{decoded.height}",
        "frames_total": len(decoded.frames),
        "processing_ms": total_ms,
        "blinks": [round(t, 3) for t in blinks],
        "turn_left_right": turn_lr,
        "turn_right_left": turn_rl,
        "frames": series_out,
    }

