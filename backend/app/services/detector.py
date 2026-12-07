"""YOLOv8 face detector service."""
from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

import numpy as np

if TYPE_CHECKING:
    from ultralytics import YOLO


@dataclass
class FaceBox:
    x1: int
    y1: int
    x2: int
    y2: int
    conf: float

    @property
    def width(self) -> int:
        return self.x2 - self.x1

    @property
    def height(self) -> int:
        return self.y2 - self.y1

    @property
    def min_side(self) -> int:
        return min(self.width, self.height)


class FaceDetector:
    """Thread-safe wrapper around YOLOv8 face detection."""

    def __init__(self, model: "YOLO", conf: float = 0.5, imgsz: int = 640) -> None:
        self._model = model
        self._conf = conf
        self._imgsz = imgsz
        self._lock = threading.Lock()

    def detect(self, img: np.ndarray) -> list[FaceBox]:
        """Run detection on an HxWx3 uint8 RGB image.

        Returns detections sorted by bounding-box area (largest first) so callers
        can pick the primary subject deterministically.
        """
        with self._lock:
            results = self._model.predict(
                img,
                conf=self._conf,
                imgsz=self._imgsz,
                verbose=False,
            )
        boxes: list[FaceBox] = []
        for r in results:
            if r.boxes is None:
                continue
            for box in r.boxes:
                coords = box.xyxy[0].cpu().numpy().astype(int)
                conf = float(box.conf[0].cpu().numpy())
                x1, y1, x2, y2 = coords
                boxes.append(FaceBox(x1=x1, y1=y1, x2=x2, y2=y2, conf=conf))

        boxes.sort(key=lambda b: b.width * b.height, reverse=True)
        return boxes


def load_detector(model_path: str | Path, conf: float, imgsz: int) -> FaceDetector:
    """Load YOLOv8 weights from disk into a thread-safe FaceDetector."""
    from ultralytics import YOLO

    model = YOLO(str(model_path))
    return FaceDetector(model=model, conf=conf, imgsz=imgsz)
