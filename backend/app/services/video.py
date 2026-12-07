"""Video upload validation, safe temp-file handling, and MP4 frame decoding."""
from __future__ import annotations

import logging
import os
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

import cv2
import numpy as np

logger = logging.getLogger(__name__)

ALLOWED_VIDEO_EXTENSIONS = {".mp4"}
ALLOWED_VIDEO_CONTENT_TYPES = {"video/mp4", "application/mp4", "application/octet-stream"}


class VideoValidationError(Exception):
    """Raised when uploaded video fails format, size, or decode validation."""

    def __init__(self, code: str, detail: str, status_code: int = 400) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class VideoFrame:
    """Single decoded RGB frame with monotonic timestamp in seconds."""

    timestamp_s: float
    rgb: np.ndarray


@dataclass(frozen=True)
class DecodedVideo:
    """Decoded video frames and container metadata."""

    frames: list[VideoFrame]
    fps: float
    duration_s: float
    width: int
    height: int


def validate_video_upload(
    filename: str | None,
    content_type: str | None,
    size_bytes: int,
    max_video_mb: int = 15,
) -> None:
    """Validate uploaded video extension, MIME type, and byte size."""
    max_bytes = max_video_mb * 1024 * 1024
    if size_bytes <= 0:
        raise VideoValidationError("VIDEO_INVALID", "Berkas video kosong atau tidak valid.", 400)
    if size_bytes > max_bytes:
        raise VideoValidationError(
            "VIDEO_TOO_LARGE",
            f"Ukuran video melebihi batas maksimum {max_video_mb} MB.",
            413,
        )

    ext = Path(filename or "").suffix.lower()
    mime = (content_type or "").split(";")[0].strip().lower()
    if ext and ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise VideoValidationError(
            "VIDEO_UNSUPPORTED",
            "Format video tidak didukung. Gunakan berkas MP4.",
            415,
        )
    if mime and mime not in ALLOWED_VIDEO_CONTENT_TYPES:
        raise VideoValidationError(
            "VIDEO_UNSUPPORTED",
            "Tipe media video tidak didukung. Gunakan video/mp4.",
            415,
        )


@contextmanager
def temporary_video_file(
    source: bytes | BinaryIO,
    suffix: str = ".mp4",
    max_video_mb: int = 15,
) -> Iterator[Path]:
    """Persist video bytes/stream to a temporary file and always delete on exit."""
    max_bytes = max_video_mb * 1024 * 1024
    fd, tmp_name = tempfile.mkstemp(prefix="att_clip_", suffix=suffix)
    tmp_path = Path(tmp_name)
    total_written = 0

    try:
        with os.fdopen(fd, "wb") as handle:
            if isinstance(source, (bytes, bytearray)):
                total_written = len(source)
                if total_written > max_bytes:
                    raise VideoValidationError(
                        "VIDEO_TOO_LARGE",
                        f"Ukuran video melebihi batas maksimum {max_video_mb} MB.",
                        413,
                    )
                handle.write(source)
            else:
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    total_written += len(chunk)
                    if total_written > max_bytes:
                        raise VideoValidationError(
                            "VIDEO_TOO_LARGE",
                            f"Ukuran video melebihi batas maksimum {max_video_mb} MB.",
                            413,
                        )
                    handle.write(chunk)

        if total_written == 0:
            raise VideoValidationError("VIDEO_INVALID", "Berkas video kosong.", 400)

        yield tmp_path
    finally:
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except OSError as exc:
            logger.warning("Failed to delete temporary video file %s: %s", tmp_path, exc)


def resize_max_side(frame_rgb: np.ndarray, max_side: int) -> np.ndarray:
    """Resize RGB image proportionally so its longest side is <= max_side."""
    if max_side <= 0:
        return frame_rgb
    h, w = frame_rgb.shape[:2]
    longest = max(h, w)
    if longest <= max_side:
        return frame_rgb
    scale = max_side / float(longest)
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    return cv2.resize(frame_rgb, (new_w, new_h), interpolation=cv2.INTER_AREA)


def decode_video(
    video_path: str | Path,
    *,
    max_duration_s: float = 5.3,
    min_duration_s: float = 1.0,
    min_fps: float = 15.0,
    max_side: int = 720,
    sample_every_n: int = 1,
) -> DecodedVideo:
    """Decode an MP4 file into resized RGB frames with monotonic timestamps.

    Preserves portrait orientation via OpenCV CAP_PROP_ORIENTATION_AUTO when supported.
    Rejects unreadable, corrupted, too-short, or low-FPS videos with VIDEO_INVALID.
    """
    path = Path(video_path)
    if not path.exists() or path.stat().st_size == 0:
        raise VideoValidationError("VIDEO_INVALID", "Rekaman tidak valid. Silakan ulangi.", 400)

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        cap.release()
        raise VideoValidationError("VIDEO_INVALID", "Rekaman tidak valid. Silakan ulangi.", 400)

    try:
        if hasattr(cv2, "CAP_PROP_ORIENTATION_AUTO"):
            cap.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)

        raw_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        if raw_fps <= 0.0 or raw_fps > 240.0:
            raise VideoValidationError(
                "VIDEO_INVALID",
                "Rekaman tidak valid atau FPS tidak terbaca. Silakan ulangi.",
                400,
            )
        if raw_fps < min_fps:
            raise VideoValidationError(
                "VIDEO_INVALID",
                "Frame rate video terlalu rendah. Silakan ulangi.",
                400,
            )

        stride = max(1, int(sample_every_n))
        frames: list[VideoFrame] = []
        frame_index = 0
        last_t = -1.0
        out_w = 0
        out_h = 0

        while True:
            ok, bgr = cap.read()
            if not ok or bgr is None or bgr.size == 0:
                break

            pos_msec = float(cap.get(cv2.CAP_PROP_POS_MSEC) or 0.0)
            t_s = pos_msec / 1000.0 if pos_msec > 0.0 else frame_index / raw_fps
            if t_s <= last_t:
                t_s = frame_index / raw_fps
            last_t = t_s

            if t_s > max_duration_s:
                break

            if frame_index % stride == 0:
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                rgb = resize_max_side(rgb, max_side)
                out_h, out_w = rgb.shape[:2]
                frames.append(VideoFrame(timestamp_s=t_s, rgb=rgb))

            frame_index += 1

        if frame_index == 0 or not frames:
            raise VideoValidationError(
                "VIDEO_INVALID",
                "Rekaman video rusak atau kosong. Silakan ulangi.",
                400,
            )

        # Account for variable-frame-rate containers by taking the larger of PTS duration and frame count/fps.
        measured_duration = max(last_t, frame_index / raw_fps)
        if measured_duration < min_duration_s:
            raise VideoValidationError(
                "VIDEO_INVALID",
                "Durasi rekaman terlalu singkat. Silakan ulangi.",
                400,
            )

        return DecodedVideo(
            frames=frames,
            fps=raw_fps,
            duration_s=measured_duration,
            width=out_w,
            height=out_h,
        )
    finally:
        cap.release()

