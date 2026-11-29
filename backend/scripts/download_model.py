"""Download YOLOv8 face detection and MediaPipe FaceLandmarker models into models/."""
from __future__ import annotations

import os
import sys
import urllib.request
from pathlib import Path

# Allow running from project root or scripts/ dir
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

MODELS_DIR = PROJECT_ROOT / "models"
MODEL_PATH = MODELS_DIR / "model.pt"
LANDMARKER_PATH = MODELS_DIR / "face_landmarker.task"
DEFAULT_LANDMARKER_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/1/face_landmarker.task"
)


def download_yolo() -> None:
    try:
        from huggingface_hub import hf_hub_download
    except ImportError:
        print("ERROR: huggingface_hub not installed. Run: uv add huggingface_hub")
        sys.exit(1)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    if MODEL_PATH.exists():
        print(f"YOLO model already exists at {MODEL_PATH}. Skipping download.")
        return

    repo_id = os.environ.get("YOLO_REPO_ID", "arnabdhar/YOLOv8-Face-Detection")
    filename = os.environ.get("YOLO_FILENAME", "model.pt")

    print(f"Downloading {filename} from {repo_id} ...")
    path = hf_hub_download(repo_id=repo_id, filename=filename, local_dir=str(MODELS_DIR))
    print(f"Saved to {path}")


def download_landmarker() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    if LANDMARKER_PATH.exists():
        print(f"Landmarker already exists at {LANDMARKER_PATH}. Skipping download.")
        return

    url = os.environ.get("LANDMARKER_URL", DEFAULT_LANDMARKER_URL)
    print(f"Downloading {LANDMARKER_PATH.name} from {url} ...")
    tmp_path = LANDMARKER_PATH.with_suffix(".task.part")
    urllib.request.urlretrieve(url, tmp_path)
    tmp_path.replace(LANDMARKER_PATH)
    print(f"Saved to {LANDMARKER_PATH}")


def download() -> None:
    download_yolo()
    download_landmarker()


if __name__ == "__main__":
    download()
