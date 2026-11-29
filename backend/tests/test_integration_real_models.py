"""Real-model integration tests (YOLOv8 + MediaPipe FaceLandmarker + FaceNet vggface2).

Uses ultralytics' bundled sample image inside an ephemeral tmp_path MP4 so no
employee face videos or embeddings are stored in the repository.
"""
from __future__ import annotations

import pathlib

import cv2
import numpy as np
import pytest
import ultralytics

from app.core.config import Settings
from app.db.models import Base, Employee, FaceEmbedding
from app.main import BACKEND_ROOT
from app.services.challenge import ChallengeStore
from app.services.detector import load_detector
from app.services.embedding_cache import EmbeddingCache
from app.services.landmarks import load_landmark_extractor
from app.services.recognizer import load_recognizer
from app.services.verification import VerificationPipeline
from tests.conftest import TestSessionLocal, test_engine

_YOLO_PATH = BACKEND_ROOT / "models" / "model.pt"
_LM_PATH = BACKEND_ROOT / "models" / "face_landmarker.task"
_ZIDANE_PATH = pathlib.Path(ultralytics.__file__).resolve().parent / "assets" / "zidane.jpg"

pytestmark = pytest.mark.skipif(
    not (_YOLO_PATH.exists() and _LM_PATH.exists() and _ZIDANE_PATH.exists()),
    reason="Real model weights or sample asset unavailable",
)


def _make_sample_mp4(tmp_path: pathlib.Path, crop_rgb: np.ndarray, frames: int = 45, fps: float = 30.0) -> pathlib.Path:
    h, w = crop_rgb.shape[:2]
    mp4 = tmp_path / "real_sample.mp4"
    writer = cv2.VideoWriter(str(mp4), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    assert writer.isOpened()
    bgr = cv2.cvtColor(crop_rgb, cv2.COLOR_RGB2BGR)
    try:
        for _ in range(frames):
            writer.write(bgr)
    finally:
        writer.release()
    return mp4


def test_real_models_health_and_pipeline_rejection(tmp_path: pathlib.Path):
    """Real YOLOv8 + FaceLandmarker + FaceNet load, reject static photo on liveness, and match embedding."""
    from fastapi.testclient import TestClient

    from app.main import app

    Base.metadata.create_all(bind=test_engine)
    try:
        with TestClient(app) as live_client:
            health = live_client.get("/api/v1/health")
            assert health.status_code == 200
            models = health.json()["models"]
            assert models == {"yolo": True, "landmarks": True, "facenet": True}

            img_bgr = cv2.imread(str(_ZIDANE_PATH))
            assert img_bgr is not None
            img_rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
            crop_rgb = img_rgb[:, img_rgb.shape[1] // 2 :]

            detector = load_detector(_YOLO_PATH, conf=0.5, imgsz=640)
            extractor = load_landmark_extractor(_LM_PATH)
            recognizer = load_recognizer()

            try:
                boxes = detector.detect(crop_rgb)
                assert len(boxes) == 1
                emb = recognizer.embed_face(crop_rgb, boxes[0], margin=0.1)
                assert emb.shape == (512,)
                assert float(np.linalg.norm(emb)) == pytest.approx(1.0, abs=1e-4)

                # Store embedding in DB-backed cache and verify self-match distance is ~0
                db = TestSessionLocal()
                try:
                    emp = Employee(employee_code="REAL01", full_name="Sample Subject", is_active=True)
                    db.add(emp)
                    db.commit()
                    db.refresh(emp)
                    db.add(FaceEmbedding(employee_id=emp.id, embedding=emb.tobytes(), pose="front"))
                    db.commit()
                    cache = EmbeddingCache()
                    cache.refresh(db)
                    matched_id, dist = cache.find_best_match(emb, threshold=1.0)
                    assert matched_id == emp.id
                    assert dist is not None and dist < 1e-4
                finally:
                    db.close()

                # Static clip MUST be rejected at active liveness stage (LIVENESS_FAILED)
                mp4 = _make_sample_mp4(tmp_path, crop_rgb, frames=45, fps=30.0)
                store = ChallengeStore()
                pipe = VerificationPipeline(
                    detector=detector,
                    landmark_extractor=extractor,
                    recognizer=recognizer,
                    embedding_cache=cache,
                    challenge_store=store,
                    settings=Settings(),
                )
                ch = store.create("check_in", force_kind="blink")
                res = pipe.verify_bytes(challenge_id=ch.challenge_id, video_source=mp4.read_bytes())
                assert res.accepted is False
                assert res.reason == "LIVENESS_FAILED"
                assert res.timings.facenet_ms == 0

                # Real-model dev analyze-video check (APP_ENV=dev)
                dev_resp = live_client.post(
                    "/api/v1/dev/analyze-video",
                    files={"video": ("sample.mp4", mp4.read_bytes(), "video/mp4")},
                )
                assert dev_resp.status_code == 200
                dev_body = dev_resp.json()
                assert dev_body["frames_total"] == 45
                assert len(dev_body["frames"]) == 45
                assert any(f["face_found"] for f in dev_body["frames"])
            finally:
                extractor.close()
    finally:
        Base.metadata.drop_all(bind=test_engine)

