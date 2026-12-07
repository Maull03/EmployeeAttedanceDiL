"""FaceNet 512-d embedding extractor shared by registration and verification."""
from __future__ import annotations

import threading
from typing import TYPE_CHECKING

import numpy as np

if TYPE_CHECKING:
    import torch
    from facenet_pytorch import InceptionResnetV1

    from app.services.detector import FaceBox


class FaceRecognizer:
    """Thread-safe wrapper around InceptionResnetV1 producing L2-normalized embeddings."""

    def __init__(self, model: "InceptionResnetV1") -> None:
        self._model = model
        self._lock = threading.Lock()

    @staticmethod
    def preprocess_face(
        img_rgb: np.ndarray,
        box: "FaceBox",
        margin: float = 0.1,
    ) -> "torch.Tensor":
        """Crop and standardize a face bounding box into a `(1, 3, 160, 160)` tensor.

        Both enrollment and runtime verification must go through this path so
        margin padding, bilinear resizing, and `[-1, 1]` normalization match.
        """
        import torch

        h, w = img_rgb.shape[:2]
        x1, y1, x2, y2 = box.x1, box.y1, box.x2, box.y2
        bw, bh = x2 - x1, y2 - y1

        mx = int(bw * margin)
        my = int(bh * margin)
        x1c = max(0, x1 - mx)
        y1c = max(0, y1 - my)
        x2c = min(w, x2 + mx)
        y2c = min(h, y2 + my)

        if x2c <= x1c or y2c <= y1c:
            raise ValueError("Empty face crop after clipping bounding box to image bounds.")

        face_crop = img_rgb[y1c:y2c, x1c:x2c]

        from PIL import Image

        pil_face = Image.fromarray(face_crop).resize((160, 160), Image.BILINEAR)
        arr = np.array(pil_face, dtype=np.float32)

        # Match facenet-pytorch fixed_image_standardization scaling: (px - 127.5) / 128.
        arr = (arr - 127.5) / 128.0
        tensor = torch.from_numpy(arr.transpose(2, 0, 1)).unsqueeze(0)
        return tensor

    def get_embedding(self, face_tensor: "torch.Tensor") -> np.ndarray:
        """Compute an L2-normalized 512-d float32 embedding vector."""
        import torch

        with self._lock:
            self._model.eval()
            with torch.no_grad():
                emb = self._model(face_tensor)
        emb_np = emb.squeeze(0).cpu().numpy().astype(np.float32)
        norm = np.linalg.norm(emb_np)
        if norm > 0:
            emb_np = emb_np / norm
        return emb_np

    def embed_face(self, img_rgb: np.ndarray, box: "FaceBox", margin: float = 0.1) -> np.ndarray:
        """Preprocess a detected face crop and return its 512-d L2-normalized embedding."""
        tensor = self.preprocess_face(img_rgb, box, margin)
        return self.get_embedding(tensor)


def load_recognizer() -> FaceRecognizer:
    """Load pretrained VGGFace2 InceptionResnetV1 weights on CPU."""
    from facenet_pytorch import InceptionResnetV1

    model = InceptionResnetV1(pretrained="vggface2").eval()
    return FaceRecognizer(model=model)
