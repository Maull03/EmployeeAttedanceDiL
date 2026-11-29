"""End-to-end verification pipeline: Challenge -> Video -> YOLO -> Landmarks -> Liveness -> FaceNet -> Match."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import BinaryIO, Literal

import numpy as np

from app.core.config import Settings
from app.services.challenge import AttendanceType, ChallengeKind, ChallengeStore
from app.services.detector import FaceBox, FaceDetector
from app.services.embedding_cache import EmbeddingCache
from app.services.landmarks import LandmarkExtractor, landmarks_consistent_with_boxes
from app.services.liveness import (
    LivenessResult,
    compute_ear,
    estimate_yaw_deg,
    evaluate_liveness,
)
from app.services.matcher import match_embeddings
from app.services.recognizer import FaceRecognizer
from app.services.video import (
    DecodedVideo,
    VideoValidationError,
    decode_video,
    temporary_video_file,
    validate_video_upload,
)

VerificationReason = Literal[
    "CHALLENGE_EXPIRED",
    "VIDEO_INVALID",
    "NO_FACE",
    "MULTIPLE_FACES",
    "LIVENESS_FAILED",
    "FACE_INCONSISTENT",
    "FACE_NOT_REGISTERED",
]


@dataclass(frozen=True)
class PipelineTimings:
    """CPU execution timings (ms) and effective processed FPS."""

    decode_ms: int = 0
    yolo_ms: int = 0
    landmarks_ms: int = 0
    liveness_ms: int = 0
    facenet_ms: int = 0
    match_ms: int = 0
    total_ms: int = 0
    effective_fps: float = 0.0


@dataclass(frozen=True)
class VerificationResult:
    """Structured pipeline decision without database attendance side effects."""

    accepted: bool
    reason: VerificationReason | None
    employee_id: int | None = None
    match_distance: float | None = None
    consistency_max_dist: float | None = None
    attendance_type: AttendanceType | None = None
    challenge_kind: ChallengeKind | None = None
    liveness: LivenessResult | None = None
    timings: PipelineTimings = field(default_factory=PipelineTimings)
    is_valid_trial: bool = True


@dataclass(frozen=True)
class _FrameObservation:
    index: int
    timestamp_s: float
    rgb: np.ndarray
    box: FaceBox
    yaw_deg: float | None


def _select_frontal_frames(
    observations: list[_FrameObservation],
    frontal_yaw_max_deg: float,
    max_frames: int = 3,
) -> list[_FrameObservation]:
    """Select up to 3 frontal frames spread across the clip."""
    if not observations:
        return []

    frontal = [
        o for o in observations
        if o.yaw_deg is not None and abs(o.yaw_deg) <= frontal_yaw_max_deg
    ]
    pool = frontal if frontal else observations

    # Rank by smallest |yaw|, largest bounding box area, highest detection confidence
    ranked = sorted(
        pool,
        key=lambda o: (
            abs(o.yaw_deg) if o.yaw_deg is not None else 90.0,
            -(o.box.width * o.box.height),
            -o.box.conf,
        ),
    )

    if len(ranked) <= max_frames:
        return ranked

    # Prefer frames spread apart in time when enough candidates exist
    selected: list[_FrameObservation] = []
    min_gap_s = 0.4
    for cand in ranked:
        if all(abs(cand.timestamp_s - s.timestamp_s) >= min_gap_s for s in selected):
            selected.append(cand)
            if len(selected) == max_frames:
                return selected

    for cand in ranked:
        if cand not in selected:
            selected.append(cand)
            if len(selected) == max_frames:
                break

    return selected


class VerificationPipeline:
    """Orchestrates challenge validation, liveness detection, and FaceNet matching."""

    def __init__(
        self,
        *,
        detector: FaceDetector,
        landmark_extractor: LandmarkExtractor,
        recognizer: FaceRecognizer,
        embedding_cache: EmbeddingCache,
        challenge_store: ChallengeStore,
        settings: Settings,
    ) -> None:
        self._detector = detector
        self._landmark_extractor = landmark_extractor
        self._recognizer = recognizer
        self._embedding_cache = embedding_cache
        self._challenge_store = challenge_store
        self._settings = settings

    def verify_bytes(
        self,
        *,
        challenge_id: str,
        video_source: bytes | BinaryIO,
        filename: str | None = "clip.mp4",
        content_type: str | None = "video/mp4",
        size_bytes: int | None = None,
    ) -> VerificationResult:
        """Validate upload, persist temporarily, run pipeline, and always clean temp file."""
        t_start = time.perf_counter()

        challenge = self._challenge_store.consume(challenge_id)
        if challenge is None:
            return VerificationResult(
                accepted=False,
                reason="CHALLENGE_EXPIRED",
                is_valid_trial=False,
                timings=PipelineTimings(total_ms=int((time.perf_counter() - t_start) * 1000)),
            )

        if size_bytes is not None:
            validate_video_upload(
                filename,
                content_type,
                size_bytes,
                max_video_mb=self._settings.MAX_VIDEO_MB,
            )

        with temporary_video_file(
            video_source,
            suffix=".mp4",
            max_video_mb=self._settings.MAX_VIDEO_MB,
        ) as tmp_path:
            return self._verify_decoded_path(
                video_path=tmp_path,
                challenge_kind=challenge.kind,
                sequence=challenge.sequence,
                attendance_type=challenge.attendance_type,
                window_seconds=float(challenge.window_seconds),
                t_start=t_start,
            )

    def verify_file(
        self,
        *,
        challenge_id: str,
        video_path: str | Path,
    ) -> VerificationResult:
        """Run verification directly on a local MP4 file (does not delete caller's file)."""
        t_start = time.perf_counter()

        challenge = self._challenge_store.consume(challenge_id)
        if challenge is None:
            return VerificationResult(
                accepted=False,
                reason="CHALLENGE_EXPIRED",
                is_valid_trial=False,
                timings=PipelineTimings(total_ms=int((time.perf_counter() - t_start) * 1000)),
            )

        return self._verify_decoded_path(
            video_path=video_path,
            challenge_kind=challenge.kind,
            sequence=challenge.sequence,
            attendance_type=challenge.attendance_type,
            window_seconds=float(challenge.window_seconds),
            t_start=t_start,
        )

    def _verify_decoded_path(
        self,
        *,
        video_path: str | Path,
        challenge_kind: ChallengeKind,
        sequence: tuple[str, str] | None,
        attendance_type: AttendanceType,
        window_seconds: float,
        t_start: float,
    ) -> VerificationResult:
        # 1. Decode video
        t_dec0 = time.perf_counter()
        try:
            decoded: DecodedVideo = decode_video(
                video_path,
                max_duration_s=window_seconds + self._settings.WINDOW_TOLERANCE_SECONDS,
                max_side=self._settings.FRAME_MAX_SIDE,
            )
        except VideoValidationError:
            total_ms = int((time.perf_counter() - t_start) * 1000)
            return VerificationResult(
                accepted=False,
                reason="VIDEO_INVALID",
                attendance_type=attendance_type,
                challenge_kind=challenge_kind,
                is_valid_trial=False,
                timings=PipelineTimings(
                    decode_ms=int((time.perf_counter() - t_dec0) * 1000),
                    total_ms=total_ms,
                ),
            )
        decode_ms = int((time.perf_counter() - t_dec0) * 1000)

        # 2. YOLOv8 face detection every YOLO_STRIDE frames
        t_yolo0 = time.perf_counter()
        stride = max(1, int(self._settings.YOLO_STRIDE))
        boxes_by_idx: dict[int, list[FaceBox]] = {}
        sampled_indices = list(range(0, len(decoded.frames), stride))
        no_face_samples = 0
        multi_face_samples = 0

        for idx in sampled_indices:
            boxes = self._detector.detect(decoded.frames[idx].rgb)
            boxes_by_idx[idx] = boxes
            if len(boxes) == 0:
                no_face_samples += 1
            elif len(boxes) > 1:
                multi_face_samples += 1

        yolo_ms = int((time.perf_counter() - t_yolo0) * 1000)
        n_sampled = max(1, len(sampled_indices))

        if no_face_samples >= max(1, int(np.ceil(n_sampled * 0.9))):
            total_ms = int((time.perf_counter() - t_start) * 1000)
            return VerificationResult(
                accepted=False,
                reason="NO_FACE",
                attendance_type=attendance_type,
                challenge_kind=challenge_kind,
                timings=PipelineTimings(
                    decode_ms=decode_ms,
                    yolo_ms=yolo_ms,
                    total_ms=total_ms,
                    effective_fps=round(len(decoded.frames) / max(1e-6, total_ms / 1000.0), 2),
                ),
            )

        if multi_face_samples > (n_sampled / 2.0):
            total_ms = int((time.perf_counter() - t_start) * 1000)
            return VerificationResult(
                accepted=False,
                reason="MULTIPLE_FACES",
                attendance_type=attendance_type,
                challenge_kind=challenge_kind,
                timings=PipelineTimings(
                    decode_ms=decode_ms,
                    yolo_ms=yolo_ms,
                    total_ms=total_ms,
                    effective_fps=round(len(decoded.frames) / max(1e-6, total_ms / 1000.0), 2),
                ),
            )

        # 3. Extract MediaPipe landmarks across all frames & verify consistency with nearest YOLO box
        t_lm0 = time.perf_counter()
        ear_series: list[tuple[float, float | None]] = []
        yaw_series: list[tuple[float, float | None]] = []
        observations: list[_FrameObservation] = []

        for idx, frame in enumerate(decoded.frames):
            nearest_yolo_idx = min(sampled_indices, key=lambda s_idx: abs(s_idx - idx))
            nearest_boxes = boxes_by_idx.get(nearest_yolo_idx, [])
            if not nearest_boxes:
                ear_series.append((frame.timestamp_s, None))
                yaw_series.append((frame.timestamp_s, None))
                continue

            lm_frame = self._landmark_extractor.extract(frame.rgb)
            matched_box = landmarks_consistent_with_boxes(lm_frame, nearest_boxes)
            if lm_frame is None or matched_box is None:
                ear_series.append((frame.timestamp_s, None))
                yaw_series.append((frame.timestamp_s, None))
                continue

            ear = compute_ear(lm_frame.points_px)
            yaw = estimate_yaw_deg(
                lm_frame.points_px,
                lm_frame.width,
                lm_frame.height,
                yaw_sign=self._settings.YAW_SIGN,
            )
            ear_series.append((frame.timestamp_s, ear))
            yaw_series.append((frame.timestamp_s, yaw))

            # Only collect frontal-candidate observations on frames with an exact YOLO box
            if idx in boxes_by_idx and len(boxes_by_idx[idx]) == 1:
                observations.append(
                    _FrameObservation(
                        index=idx,
                        timestamp_s=frame.timestamp_s,
                        rgb=frame.rgb,
                        box=boxes_by_idx[idx][0],
                        yaw_deg=yaw,
                    )
                )

        landmarks_ms = int((time.perf_counter() - t_lm0) * 1000)

        # 4. Active liveness check (MUST pass before calling FaceNet)
        t_live0 = time.perf_counter()
        liveness_res = evaluate_liveness(
            challenge_kind=challenge_kind,
            sequence=sequence,
            ear_series=ear_series,
            yaw_series=yaw_series,
            fps=decoded.fps,
            window_seconds=window_seconds,
            window_tolerance_seconds=self._settings.WINDOW_TOLERANCE_SECONDS,
            ear_threshold=self._settings.EAR_THRESHOLD,
            ear_min_frames=self._settings.EAR_MIN_FRAMES,
            ear_max_frames=self._settings.EAR_MAX_FRAMES,
            yaw_threshold_deg=self._settings.YAW_THRESHOLD_DEG,
        )
        liveness_ms = int((time.perf_counter() - t_live0) * 1000)

        if not liveness_res.passed:
            total_ms = int((time.perf_counter() - t_start) * 1000)
            return VerificationResult(
                accepted=False,
                reason="LIVENESS_FAILED",
                attendance_type=attendance_type,
                challenge_kind=challenge_kind,
                liveness=liveness_res,
                timings=PipelineTimings(
                    decode_ms=decode_ms,
                    yolo_ms=yolo_ms,
                    landmarks_ms=landmarks_ms,
                    liveness_ms=liveness_ms,
                    total_ms=total_ms,
                    effective_fps=round(len(decoded.frames) / max(1e-6, total_ms / 1000.0), 2),
                ),
            )

        # 5. Select up to 3 frontal frames and extract FaceNet 512-d embeddings
        selected_obs = _select_frontal_frames(
            observations,
            frontal_yaw_max_deg=self._settings.FRONTAL_YAW_MAX_DEG,
            max_frames=3,
        )
        if not selected_obs:
            total_ms = int((time.perf_counter() - t_start) * 1000)
            return VerificationResult(
                accepted=False,
                reason="NO_FACE",
                attendance_type=attendance_type,
                challenge_kind=challenge_kind,
                liveness=liveness_res,
                timings=PipelineTimings(
                    decode_ms=decode_ms,
                    yolo_ms=yolo_ms,
                    landmarks_ms=landmarks_ms,
                    liveness_ms=liveness_ms,
                    total_ms=total_ms,
                    effective_fps=round(len(decoded.frames) / max(1e-6, total_ms / 1000.0), 2),
                ),
            )

        t_fn0 = time.perf_counter()
        embeddings: list[np.ndarray] = []
        for obs in selected_obs:
            emb = self._recognizer.embed_face(
                obs.rgb,
                obs.box,
                margin=self._settings.FACE_CROP_MARGIN,
            )
            embeddings.append(emb)
        facenet_ms = int((time.perf_counter() - t_fn0) * 1000)

        # 6. Consistency + Euclidean matching
        t_match0 = time.perf_counter()
        outcome = match_embeddings(
            embeddings,
            self._embedding_cache,
            threshold=self._settings.FACE_MATCH_THRESHOLD,
        )
        match_ms = int((time.perf_counter() - t_match0) * 1000)
        total_ms = int((time.perf_counter() - t_start) * 1000)

        timings = PipelineTimings(
            decode_ms=decode_ms,
            yolo_ms=yolo_ms,
            landmarks_ms=landmarks_ms,
            liveness_ms=liveness_ms,
            facenet_ms=facenet_ms,
            match_ms=match_ms,
            total_ms=total_ms,
            effective_fps=round(len(decoded.frames) / max(1e-6, total_ms / 1000.0), 2),
        )

        return VerificationResult(
            accepted=outcome.matched,
            reason=outcome.reason,
            employee_id=outcome.employee_id,
            match_distance=outcome.distance,
            consistency_max_dist=outcome.consistency_max_dist,
            attendance_type=attendance_type,
            challenge_kind=challenge_kind,
            liveness=liveness_res,
            timings=timings,
        )

