"""Deterministic tests for ChallengeStore, Landmark consistency, Matcher, VerificationPipeline, and /dev."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.models import Employee, FaceEmbedding
from app.services.challenge import ChallengeStore
from app.services.detector import FaceBox
from app.services.embedding_cache import EmbeddingCache
from app.services.landmarks import LandmarkFrame, landmarks_consistent_with_boxes
from app.services.matcher import check_embedding_consistency, match_embeddings
from app.services.verification import VerificationPipeline
from tests.conftest import TestSessionLocal
from tests.test_liveness import _make_eye_landmarks, _make_yaw_landmarks


def _write_mp4_bytes(tmp_path: Path, name: str = "clip.mp4", num_frames: int = 40, fps: float = 20.0) -> bytes:
    p = tmp_path / name
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(p), fourcc, fps, (320, 240))
    assert writer.isOpened()
    try:
        for i in range(num_frames):
            frame = np.full((240, 320, 3), (i * 5) % 255, dtype=np.uint8)
            writer.write(frame)
    finally:
        writer.release()
    return p.read_bytes()


def test_challenge_store_ttl_and_single_use():
    now = [datetime(2026, 11, 26, 8, 0, 0, tzinfo=timezone.utc)]
    store = ChallengeStore(now_fn=lambda: now[0])

    ch = store.create("check_in", force_kind="blink", ttl_seconds=30, window_seconds=5)
    assert ch.kind == "blink"
    assert ch.sequence is None
    assert ch.instruction == "Silakan berkedip"

    # Consume once succeeds
    consumed = store.consume(ch.challenge_id)
    assert consumed is not None
    assert consumed.challenge_id == ch.challenge_id
    # Replay fails
    assert store.consume(ch.challenge_id) is None

    # Expired challenge fails
    ch2 = store.create("check_out", force_kind="turn", ttl_seconds=30)
    assert ch2.kind == "turn"
    assert ch2.sequence in (("left", "right"), ("right", "left"))
    now[0] = now[0] + timedelta(seconds=31)
    assert store.consume(ch2.challenge_id) is None


def test_landmarks_consistent_with_yolo_box():
    pts = _make_yaw_landmarks(0.0, width=480, height=640)
    lm = LandmarkFrame(points_px=pts, width=480, height=640)
    inside_box = FaceBox(x1=50, y1=100, x2=430, y2=550, conf=0.95)
    far_box = FaceBox(x1=0, y1=0, x2=40, y2=40, conf=0.95)

    assert landmarks_consistent_with_boxes(lm, [inside_box]) == inside_box
    assert landmarks_consistent_with_boxes(lm, [far_box]) is None


def test_matcher_consistency_and_euclidean_cache(client: TestClient):
    rng = np.random.default_rng(7)
    base_vec = rng.normal(size=512).astype(np.float32)
    base_vec /= np.linalg.norm(base_vec)

    # Consistent vectors pass
    v1 = base_vec.copy()
    v2 = base_vec + rng.normal(scale=0.01, size=512).astype(np.float32)
    v2 /= np.linalg.norm(v2)
    ok, dist = check_embedding_consistency([v1, v2], max_pairwise_dist=1.0)
    assert ok is True
    assert dist < 1.0

    # Opposite vectors fail consistency
    bad_ok, bad_dist = check_embedding_consistency([v1, -v1], max_pairwise_dist=1.0)
    assert bad_ok is False
    assert bad_dist >= 1.0

    # DB-backed EmbeddingCache match vs unknown
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code="K001", full_name="Andi", is_active=True)
        db.add(emp)
        db.commit()
        db.refresh(emp)

        db.add(FaceEmbedding(employee_id=emp.id, embedding=base_vec.tobytes(), pose="front"))
        db.commit()

        cache = EmbeddingCache()
        cache.refresh(db)

        matched = match_embeddings([v1, v2], cache, threshold=1.0)
        assert matched.matched is True
        assert matched.employee_id == emp.id
        assert matched.distance is not None and matched.distance < 0.2

        unknown = -base_vec
        rejected = match_embeddings([unknown, unknown], cache, threshold=1.0)
        assert rejected.matched is False
        assert rejected.reason == "FACE_NOT_REGISTERED"
    finally:
        db.close()


def _make_open_and_closed_landmarks(closed: bool) -> LandmarkFrame:
    pts = _make_yaw_landmarks(0.0, width=320, height=240)
    eye_pts = _make_eye_landmarks(ear_open=not closed)
    # Copy eye coordinates and shift inside (30..290, 20..220)
    for idx in (33, 160, 158, 133, 153, 144, 362, 385, 387, 263, 373, 380):
        pts[idx] = eye_pts[idx]
    return LandmarkFrame(points_px=pts, width=320, height=240)


def test_verification_pipeline_liveness_gate_and_success(tmp_path: Path, client: TestClient):
    mp4_bytes = _write_mp4_bytes(tmp_path, num_frames=40, fps=20.0)
    settings = Settings(YOLO_STRIDE=3, FACE_MATCH_THRESHOLD=1.0)
    store = ChallengeStore()

    rng = np.random.default_rng(123)
    emp_vec = rng.normal(size=512).astype(np.float32)
    emp_vec /= np.linalg.norm(emp_vec)

    db = TestSessionLocal()
    try:
        emp = Employee(employee_code="K002", full_name="Siti", is_active=True)
        db.add(emp)
        db.commit()
        db.refresh(emp)
        db.add(FaceEmbedding(employee_id=emp.id, embedding=emp_vec.tobytes(), pose="front"))
        db.commit()
        emp_id = emp.id
        cache = EmbeddingCache()
        cache.refresh(db)
    finally:
        db.close()

    detector = MagicMock()
    detector.detect.return_value = [FaceBox(x1=20, y1=10, x2=300, y2=230, conf=0.95)]

    recognizer = MagicMock()
    recognizer.embed_face.return_value = emp_vec

    # 1. Failed liveness (always open eyes) MUST NOT invoke FaceNet recognizer
    open_lm = _make_open_and_closed_landmarks(closed=False)
    lm_no_blink = MagicMock()
    lm_no_blink.extract.return_value = open_lm

    pipe_fail = VerificationPipeline(
        detector=detector,
        landmark_extractor=lm_no_blink,
        recognizer=recognizer,
        embedding_cache=cache,
        challenge_store=store,
        settings=settings,
    )
    ch1 = store.create("check_in", force_kind="blink")
    res_fail = pipe_fail.verify_bytes(challenge_id=ch1.challenge_id, video_source=mp4_bytes)
    assert res_fail.accepted is False
    assert res_fail.reason == "LIVENESS_FAILED"
    recognizer.embed_face.assert_not_called()

    # 2. Expired/replayed challenge returns CHALLENGE_EXPIRED with is_valid_trial=False
    res_replay = pipe_fail.verify_bytes(challenge_id=ch1.challenge_id, video_source=mp4_bytes)
    assert res_replay.accepted is False
    assert res_replay.reason == "CHALLENGE_EXPIRED"
    assert res_replay.is_valid_trial is False

    # 3. Passing blink sequence runs FaceNet and matches registered employee
    closed_lm = _make_open_and_closed_landmarks(closed=True)
    call_count = [0]

    def extract_with_blink(_rgb):
        call_count[0] += 1
        if 10 <= call_count[0] <= 12:
            return closed_lm
        return open_lm

    lm_blink = MagicMock()
    lm_blink.extract.side_effect = extract_with_blink

    pipe_ok = VerificationPipeline(
        detector=detector,
        landmark_extractor=lm_blink,
        recognizer=recognizer,
        embedding_cache=cache,
        challenge_store=store,
        settings=settings,
    )
    ch2 = store.create("check_in", force_kind="blink")
    res_ok = pipe_ok.verify_bytes(challenge_id=ch2.challenge_id, video_source=mp4_bytes)
    assert res_ok.accepted is True
    assert res_ok.reason is None
    assert res_ok.employee_id == emp_id
    assert res_ok.match_distance is not None and res_ok.match_distance < 0.01
    assert recognizer.embed_face.call_count >= 1


def test_verification_pipeline_no_face_and_multiple_faces(tmp_path: Path):
    mp4_bytes = _write_mp4_bytes(tmp_path, num_frames=30, fps=20.0)
    settings = Settings(YOLO_STRIDE=3)
    store = ChallengeStore()
    cache = EmbeddingCache()
    lm = MagicMock()
    rec = MagicMock()

    # NO_FACE
    det_empty = MagicMock()
    det_empty.detect.return_value = []
    pipe_empty = VerificationPipeline(
        detector=det_empty,
        landmark_extractor=lm,
        recognizer=rec,
        embedding_cache=cache,
        challenge_store=store,
        settings=settings,
    )
    ch_no = store.create("check_in", force_kind="blink")
    res_no = pipe_empty.verify_bytes(challenge_id=ch_no.challenge_id, video_source=mp4_bytes)
    assert res_no.reason == "NO_FACE"
    rec.embed_face.assert_not_called()

    # MULTIPLE_FACES
    det_multi = MagicMock()
    det_multi.detect.return_value = [
        FaceBox(0, 0, 100, 100, 0.9),
        FaceBox(120, 0, 220, 100, 0.9),
    ]
    pipe_multi = VerificationPipeline(
        detector=det_multi,
        landmark_extractor=lm,
        recognizer=rec,
        embedding_cache=cache,
        challenge_store=store,
        settings=settings,
    )
    ch_multi = store.create("check_in", force_kind="blink")
    res_multi = pipe_multi.verify_bytes(challenge_id=ch_multi.challenge_id, video_source=mp4_bytes)
    assert res_multi.reason == "MULTIPLE_FACES"
    rec.embed_face.assert_not_called()


def test_dev_endpoint_blocked_when_not_dev(client: TestClient, monkeypatch, tmp_path: Path):
    from app.api.v1 import dev as dev_module

    monkeypatch.setattr(dev_module.settings, "APP_ENV", "prod")
    mp4_bytes = _write_mp4_bytes(tmp_path, num_frames=25, fps=20.0)
    resp = client.post(
        "/api/v1/dev/analyze-video",
        files={"video": ("clip.mp4", mp4_bytes, "video/mp4")},
    )
    assert resp.status_code == 404

