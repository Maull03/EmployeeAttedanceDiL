"""MediaPipe FaceLandmarker wrapper (Tasks API) and YOLO box consistency helpers."""
from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import numpy as np

if TYPE_CHECKING:
    from app.services.detector import FaceBox

logger = logging.getLogger(__name__)

# Anchor indices used to verify landmarks align inside a YOLO face bounding box
_ANCHOR_LANDMARK_INDICES = (1, 33, 61, 152, 263, 291)


@dataclass(frozen=True)
class LandmarkFrame:
    """Extracted facial landmarks in pixel coordinates for one frame."""

    points_px: np.ndarray  # shape (N, 3) float32: (x_px, y_px, z_rel)
    width: int
    height: int


class LandmarkExtractor(Protocol):
    """Protocol allowing deterministic synthetic extractors in unit tests."""

    def extract(self, img_rgb: np.ndarray) -> LandmarkFrame | None:
        """Extract facial landmarks from an RGB image, or return None if no face found."""
        ...

    def close(self) -> None:
        """Release underlying model resources."""
        ...


class MediaPipeLandmarkExtractor:
    """Thread-safe MediaPipe FaceLandmarker (RunningMode.IMAGE) on CPU."""

    def __init__(self, landmarker) -> None:
        self._landmarker = landmarker
        self._lock = threading.Lock()

    def extract(self, img_rgb: np.ndarray) -> LandmarkFrame | None:
        if img_rgb is None or img_rgb.size == 0:
            return None

        import mediapipe as mp

        h, w = img_rgb.shape[:2]
        rgb_contig = np.ascontiguousarray(img_rgb, dtype=np.uint8)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_contig)

        with self._lock:
            result = self._landmarker.detect(mp_image)

        if not result.face_landmarks:
            return None

        face_lms = result.face_landmarks[0]
        pts = np.array(
            [(lm.x * w, lm.y * h, lm.z * w) for lm in face_lms],
            dtype=np.float32,
        )
        return LandmarkFrame(points_px=pts, width=w, height=h)

    def close(self) -> None:
        with self._lock:
            if self._landmarker is not None:
                self._landmarker.close()
                self._landmarker = None


def load_landmark_extractor(
    model_path: str | Path,
    *,
    min_detection_confidence: float = 0.5,
    min_presence_confidence: float = 0.5,
) -> MediaPipeLandmarkExtractor:
    """Initialize MediaPipe FaceLandmarker once from a deterministic model asset path."""
    path = Path(model_path)
    if not path.exists():
        raise FileNotFoundError(f"FaceLandmarker asset not found at {path}")

    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core import base_options

    options = vision.FaceLandmarkerOptions(
        base_options=base_options.BaseOptions(
            model_asset_path=str(path),
            delegate=base_options.BaseOptions.Delegate.CPU,
        ),
        running_mode=vision.RunningMode.IMAGE,
        num_faces=1,
        min_face_detection_confidence=min_detection_confidence,
        min_face_presence_confidence=min_presence_confidence,
        min_tracking_confidence=0.5,
    )
    landmarker = vision.FaceLandmarker.create_from_options(options)
    return MediaPipeLandmarkExtractor(landmarker=landmarker)


def landmarks_consistent_with_boxes(
    landmarks: LandmarkFrame | None,
    boxes: list["FaceBox"],
    margin: float = 0.15,
) -> "FaceBox | None":
    """Return the YOLO FaceBox containing the extracted landmarks, or None if inconsistent."""
    if landmarks is None or not boxes:
        return None

    pts = landmarks.points_px
    if pts.shape[0] <= max(_ANCHOR_LANDMARK_INDICES):
        return None

    anchors = pts[list(_ANCHOR_LANDMARK_INDICES), :2]

    for box in boxes:
        bw = max(1, box.width)
        bh = max(1, box.height)
        pad_x = bw * margin
        pad_y = bh * margin
        x1 = box.x1 - pad_x
        y1 = box.y1 - pad_y
        x2 = box.x2 + pad_x
        y2 = box.y2 + pad_y

        inside = (
            (anchors[:, 0] >= x1)
            & (anchors[:, 0] <= x2)
            & (anchors[:, 1] >= y1)
            & (anchors[:, 1] <= y2)
        )
        if int(np.sum(inside)) >= len(_ANCHOR_LANDMARK_INDICES) - 1:
            return box

    return None

