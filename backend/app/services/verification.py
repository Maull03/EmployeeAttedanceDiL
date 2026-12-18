"""Verification pipeline orchestrating video decode, detection, landmarks, liveness, and matching."""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, BinaryIO, Literal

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
from app.services.matcher import PREPROCESSING_VERSION, match_embeddings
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

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class PipelineTimings:
    """CPU execution timings (ms), frame counts, and effective processed FPS."""

    decode_ms: int = 0
    yolo_ms: int = 0
    landmarks_ms: int = 0
    liveness_ms: int = 0
    facenet_ms: int = 0
    match_ms: int = 0
    total_ms: int = 0
    effective_fps: float = 0.0
    frames_decoded: int = 0
    frames_with_face: int = 0
    video_duration_s: float | None = None
    video_resolution: str | None = None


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
    diagnostics: dict[str, Any] | None = None


def _summarize_probe_frames(
    observations: list[_FrameObservation],
    selected_obs: list[_FrameObservation],
    frontal_yaw_max_deg: float,
) -> dict[str, Any]:
    """Summarize frame candidates, frontal coverage, and selected yaws without pixel data."""
    candidate_frames = len(observations)
    frontal_frames = sum(
        1
        for o in observations
        if o.yaw_deg is not None and abs(o.yaw_deg) <= frontal_yaw_max_deg
    )
    return {
        "candidate_frames": candidate_frames,
        "frontal_frames": frontal_frames,
        "used_non_frontal_fallback": candidate_frames > 0 and frontal_frames == 0,
        "selected_frame_yaws": [
            round(o.yaw_deg, 2) if o.yaw_deg is not None else None for o in selected_obs
        ],
    }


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

    # Space selected frames across the clip so embedding averaging damps single-frame pose noise.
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
        request_id: str | None = None,
        collect_strategy_scores: bool = False,
    ) -> VerificationResult:
        """Validate upload, persist temporarily, run pipeline, and always clean temp file."""
        req_tag = request_id or "-"
        t_start = time.perf_counter()

        challenge = self._challenge_store.consume(challenge_id)
        if challenge is None:
            logger.info("[req=%s] stage=challenge_consume result=CHALLENGE_EXPIRED", req_tag)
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
                request_id=req_tag,
                collect_strategy_scores=collect_strategy_scores,
            )

    def verify_file(
        self,
        *,
        challenge_id: str,
        video_path: str | Path,
        request_id: str | None = None,
        collect_strategy_scores: bool = False,
    ) -> VerificationResult:
        """Run verification directly on a local MP4 file (does not delete caller's file)."""
        req_tag = request_id or "-"
        t_start = time.perf_counter()

        challenge = self._challenge_store.consume(challenge_id)
        if challenge is None:
            logger.info("[req=%s] stage=challenge_consume result=CHALLENGE_EXPIRED", req_tag)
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
            request_id=req_tag,
            collect_strategy_scores=collect_strategy_scores,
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
        request_id: str = "-",
        collect_strategy_scores: bool = False,
    ) -> VerificationResult:
        logger.info("[req=%s] stage=decode_started", request_id)
        t_dec0 = time.perf_counter()
        try:
            decoded: DecodedVideo = decode_video(
                video_path,
                max_duration_s=window_seconds + self._settings.WINDOW_TOLERANCE_SECONDS,
                max_side=self._settings.FRAME_MAX_SIDE,
            )
        except VideoValidationError as exc:
            decode_ms = int((time.perf_counter() - t_dec0) * 1000)
            total_ms = int((time.perf_counter() - t_start) * 1000)
            logger.info(
                "[req=%s] stage=decode_failed decode_ms=%d reason=%s",
                request_id,
                decode_ms,
                exc.code,
            )
            return VerificationResult(
                accepted=False,
                reason="VIDEO_INVALID",
                attendance_type=attendance_type,
                challenge_kind=challenge_kind,
                is_valid_trial=False,
                timings=PipelineTimings(
                    decode_ms=decode_ms,
                    total_ms=total_ms,
                ),
            )
        decode_ms = int((time.perf_counter() - t_dec0) * 1000)
        n_frames = len(decoded.frames)
        resolution = f"{decoded.width}x{decoded.height}"
        logger.info(
            "[req=%s] stage=decode_completed decode_ms=%d frames=%d fps=%.2f duration_s=%.2f res=%s",
            request_id,
            decode_ms,
            n_frames,
            decoded.fps,
            decoded.duration_s,
            resolution,
        )

        logger.info("[req=%s] stage=yolo_started stride=%d", request_id, self._settings.YOLO_STRIDE)
        t_yolo0 = time.perf_counter()
        stride = max(1, int(self._settings.YOLO_STRIDE))
        boxes_by_idx: dict[int, list[FaceBox]] = {}
        sampled_indices = list(range(0, n_frames, stride))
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
        logger.info(
            "[req=%s] stage=yolo_completed yolo_ms=%d sampled=%d no_face=%d multi_face=%d",
            request_id,
            yolo_ms,
            len(sampled_indices),
            no_face_samples,
            multi_face_samples,
        )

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
                    effective_fps=round(n_frames / max(1e-6, total_ms / 1000.0), 2),
                    frames_decoded=n_frames,
                    video_duration_s=round(decoded.duration_s, 3),
                    video_resolution=resolution,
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
                    effective_fps=round(n_frames / max(1e-6, total_ms / 1000.0), 2),
                    frames_decoded=n_frames,
                    video_duration_s=round(decoded.duration_s, 3),
                    video_resolution=resolution,
                ),
            )

        logger.info("[req=%s] stage=landmarks_started frames=%d", request_id, n_frames)
        t_lm0 = time.perf_counter()
        ear_series: list[tuple[float, float | None]] = []
        yaw_series: list[tuple[float, float | None]] = []
        observations: list[_FrameObservation] = []
        frames_with_face = 0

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

            frames_with_face += 1
            ear = compute_ear(lm_frame.points_px)
            yaw = estimate_yaw_deg(
                lm_frame.points_px,
                lm_frame.width,
                lm_frame.height,
                yaw_sign=self._settings.YAW_SIGN,
            )
            ear_series.append((frame.timestamp_s, ear))
            yaw_series.append((frame.timestamp_s, yaw))

            # Restrict embedding candidates to YOLO-sampled frames so crops align with exact detections.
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
        logger.info(
            "[req=%s] stage=landmarks_completed landmarks_ms=%d frames_with_face=%d",
            request_id,
            landmarks_ms,
            frames_with_face,
        )

        # Gate identity matching behind liveness so failed attempts never run FaceNet.
        logger.info("[req=%s] stage=liveness_started kind=%s", request_id, challenge_kind)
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
        logger.info(
            "[req=%s] stage=liveness_completed liveness_ms=%d passed=%s reason=%s",
            request_id,
            liveness_ms,
            liveness_res.passed,
            liveness_res.reason,
        )

        probe_summary = _summarize_probe_frames(
            observations,
            [],
            frontal_yaw_max_deg=self._settings.FRONTAL_YAW_MAX_DEG,
        )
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
                    effective_fps=round(n_frames / max(1e-6, total_ms / 1000.0), 2),
                    frames_decoded=n_frames,
                    frames_with_face=frames_with_face,
                    video_duration_s=round(decoded.duration_s, 3),
                    video_resolution=resolution,
                ),
                diagnostics={
                    **probe_summary,
                    "configured_threshold": self._settings.FACE_MATCH_THRESHOLD,
                    "embedding_dim": None,
                    "embedding_norm": None,
                    "top_candidates": [],
                    "top1_distance": None,
                    "top2_distance": None,
                    "consistency_max_dist": None,
                    "matcher_decision": "not_run",
                    "matcher_reason": "LIVENESS_FAILED",
                    "preprocessing_version": PREPROCESSING_VERSION,
                    "strategy_scores": None,
                },
            )

        selected_obs = _select_frontal_frames(
            observations,
            frontal_yaw_max_deg=self._settings.FRONTAL_YAW_MAX_DEG,
            max_frames=3,
        )
        probe_summary = _summarize_probe_frames(
            observations,
            selected_obs,
            frontal_yaw_max_deg=self._settings.FRONTAL_YAW_MAX_DEG,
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
                    effective_fps=round(n_frames / max(1e-6, total_ms / 1000.0), 2),
                    frames_decoded=n_frames,
                    frames_with_face=frames_with_face,
                    video_duration_s=round(decoded.duration_s, 3),
                    video_resolution=resolution,
                ),
            )

        logger.info("[req=%s] stage=facenet_started selected=%d", request_id, len(selected_obs))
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
        logger.info("[req=%s] stage=facenet_completed facenet_ms=%d", request_id, facenet_ms)

        logger.info("[req=%s] stage=match_started", request_id)
        t_match0 = time.perf_counter()
        outcome = match_embeddings(
            embeddings,
            self._embedding_cache,
            threshold=self._settings.FACE_MATCH_THRESHOLD,
            collect_strategy_scores=collect_strategy_scores,
        )
        match_ms = int((time.perf_counter() - t_match0) * 1000)
        total_ms = int((time.perf_counter() - t_start) * 1000)
        logger.info(
            "[req=%s] stage=match_completed match_ms=%d matched=%s reason=%s",
            request_id,
            match_ms,
            outcome.matched,
            outcome.reason,
        )

        timings = PipelineTimings(
            decode_ms=decode_ms,
            yolo_ms=yolo_ms,
            landmarks_ms=landmarks_ms,
            liveness_ms=liveness_ms,
            facenet_ms=facenet_ms,
            match_ms=match_ms,
            total_ms=total_ms,
            effective_fps=round(n_frames / max(1e-6, total_ms / 1000.0), 2),
            frames_decoded=n_frames,
            frames_with_face=frames_with_face,
            video_duration_s=round(decoded.duration_s, 3),
            video_resolution=resolution,
        )

        match_diag = outcome.diagnostics
        diagnostics = {
            **probe_summary,
            "configured_threshold": self._settings.FACE_MATCH_THRESHOLD,
            "embedding_dim": match_diag.embedding_dim if match_diag is not None else None,
            "embedding_norm": match_diag.embedding_norm if match_diag is not None else None,
            "top_candidates": (
                list(match_diag.top_candidates) if match_diag is not None else []
            ),
            "top1_distance": match_diag.top1_dist if match_diag is not None else None,
            "top2_distance": match_diag.top2_dist if match_diag is not None else None,
            "consistency_max_dist": outcome.consistency_max_dist,
            "matcher_decision": "accepted" if outcome.matched else "rejected",
            "matcher_reason": outcome.reason,
            "preprocessing_version": PREPROCESSING_VERSION,
            "strategy_scores": match_diag.strategy_scores if match_diag is not None else None,
        }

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
            diagnostics=diagnostics,
        )

