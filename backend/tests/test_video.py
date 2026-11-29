"""Deterministic unit tests for app.services.video."""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import pytest

from app.services.video import (
    VideoValidationError,
    decode_video,
    temporary_video_file,
    validate_video_upload,
)


def _write_synthetic_mp4(
    path: Path,
    *,
    width: int = 640,
    height: int = 480,
    fps: float = 30.0,
    num_frames: int = 45,
) -> Path:
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(path), fourcc, fps, (width, height))
    assert writer.isOpened(), "Failed to create synthetic MP4 with OpenCV"
    try:
        for i in range(num_frames):
            frame = np.full((height, width, 3), (i * 4) % 255, dtype=np.uint8)
            cv2.rectangle(frame, (40, 40), (width - 40, height - 40), (0, 200, 100), 3)
            writer.write(frame)
    finally:
        writer.release()
    return path


def test_decode_valid_video_and_resize_portrait(tmp_path: Path):
    mp4 = _write_synthetic_mp4(tmp_path / "portrait.mp4", width=720, height=1280, fps=30.0, num_frames=45)
    decoded = decode_video(mp4, max_duration_s=5.3, max_side=720)

    assert len(decoded.frames) == 45
    assert decoded.fps == pytest.approx(30.0, abs=0.5)
    assert decoded.duration_s >= 1.0
    # Longest side resized to <= 720 preserving portrait orientation (height > width)
    assert decoded.height == 720
    assert decoded.width == 405
    timestamps = [f.timestamp_s for f in decoded.frames]
    assert timestamps == sorted(timestamps)
    assert len(set(timestamps)) == len(timestamps)


def test_decode_corrupted_video_rejected(tmp_path: Path):
    corrupt = tmp_path / "corrupt.mp4"
    corrupt.write_bytes(b"not a valid mp4 stream at all")
    with pytest.raises(VideoValidationError) as exc:
        decode_video(corrupt)
    assert exc.value.code == "VIDEO_INVALID"


def test_decode_too_short_video_rejected(tmp_path: Path):
    short_mp4 = _write_synthetic_mp4(tmp_path / "short.mp4", fps=30.0, num_frames=10)
    with pytest.raises(VideoValidationError) as exc:
        decode_video(short_mp4, min_duration_s=1.0)
    assert exc.value.code == "VIDEO_INVALID"


def test_decode_low_fps_rejected(tmp_path: Path):
    low_fps = _write_synthetic_mp4(tmp_path / "low_fps.mp4", fps=10.0, num_frames=20)
    with pytest.raises(VideoValidationError) as exc:
        decode_video(low_fps, min_fps=15.0)
    assert exc.value.code == "VIDEO_INVALID"


def test_validate_video_upload_checks_type_and_size():
    validate_video_upload("clip.mp4", "video/mp4", 1024, max_video_mb=15)

    with pytest.raises(VideoValidationError) as bad_ext:
        validate_video_upload("clip.avi", "video/x-msvideo", 1024, max_video_mb=15)
    assert bad_ext.value.code == "VIDEO_UNSUPPORTED"
    assert bad_ext.value.status_code == 415

    with pytest.raises(VideoValidationError) as too_big:
        validate_video_upload("clip.mp4", "video/mp4", 16 * 1024 * 1024, max_video_mb=15)
    assert too_big.value.code == "VIDEO_TOO_LARGE"
    assert too_big.value.status_code == 413


def test_temporary_video_file_cleaned_on_success_and_error():
    captured_path: Path | None = None
    with temporary_video_file(b"dummy mp4 bytes") as tmp:
        captured_path = tmp
        assert tmp.exists()
    assert captured_path is not None and not captured_path.exists()

    captured_err_path: Path | None = None
    with pytest.raises(RuntimeError):
        with temporary_video_file(b"dummy mp4 bytes") as tmp:
            captured_err_path = tmp
            assert tmp.exists()
            raise RuntimeError("boom")
    assert captured_err_path is not None and not captured_err_path.exists()

