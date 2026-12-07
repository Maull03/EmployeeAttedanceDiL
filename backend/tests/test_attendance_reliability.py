"""Phase 5.2.2 regression tests: event-loop responsiveness, disconnects, locks, cleanup, and request IDs."""
from __future__ import annotations

import logging
import tempfile
import threading
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.models import AttendanceRecord, Employee, VerificationAttempt
from app.services.detector import FaceBox, FaceDetector
from app.services.landmarks import LandmarkFrame
from app.services.recognizer import FaceRecognizer
from app.services.verification import (
    PipelineTimings,
    VerificationPipeline,
    VerificationResult,
)
from tests.conftest import TestSessionLocal
from tests.test_liveness import _make_eye_landmarks, _make_yaw_landmarks


def _device_headers(extra: dict | None = None) -> dict:
    headers = {"X-Device-Key": settings.DEVICE_API_KEY}
    if extra:
        headers.update(extra)
    return headers


def _seed_employee(code: str = "REL01", name: str = "Reli Test") -> int:
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code=code, full_name=name, is_active=True)
        db.add(emp)
        db.commit()
        db.refresh(emp)
        return emp.id
    finally:
        db.close()


def _make_mp4_bytes(tmp_path: Path, num_frames: int = 30, fps: float = 20.0) -> bytes:
    path = tmp_path / "rel.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (160, 120))
    assert writer.isOpened()
    try:
        for i in range(num_frames):
            frame = np.full((120, 160, 3), (i * 7) % 255, dtype=np.uint8)
            writer.write(frame)
    finally:
        writer.release()
    return path.read_bytes()


def test_request_id_correlation_and_connection_close_headers(
    client: TestClient, caplog
):
    emp_id = _seed_employee("REL02", "Korelasi ID")
    caplog.set_level(logging.INFO)

    ch = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=_device_headers({"X-Request-ID": "scan-rel-001"}),
    )
    assert ch.status_code == 200
    assert ch.headers.get("X-Request-ID") == "scan-rel-001"
    assert ch.headers.get("Connection") == "close"
    cid = ch.json()["challenge_id"]

    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.33,
            attendance_type="check_in",
            challenge_kind="blink",
            timings=PipelineTimings(decode_ms=20, yolo_ms=100, total_ms=120),
        )
        ver = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": cid},
            files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")},
            headers=_device_headers({"X-Request-ID": "scan-rel-001"}),
        )

    assert ver.status_code == 200
    assert ver.headers.get("X-Request-ID") == "scan-rel-001"
    assert ver.headers.get("Connection") == "close"
    assert ver.json()["debug"]["request_id"] == "scan-rel-001"
    assert any("scan-rel-001" in rec.message and "stage=response_sent" in rec.message for rec in caplog.records)


def test_health_stays_responsive_during_slow_inference(client: TestClient):
    emp_id = _seed_employee("REL03", "Slow Inference")
    entered = threading.Event()
    release = threading.Event()
    health_timings: list[float] = []

    def _slow_verify(**kwargs):
        entered.set()
        release.wait(timeout=3.0)
        return VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            attendance_type="check_in",
            challenge_kind="blink",
            timings=PipelineTimings(total_ms=800),
        )

    with patch.object(VerificationPipeline, "verify_bytes", side_effect=_slow_verify):
        verify_result_box: list[int] = []

        def _run_verify():
            r = client.post(
                "/api/v1/attendance/verify",
                data={"challenge_id": "slow-c"},
                files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")},
                headers=_device_headers(),
            )
            verify_result_box.append(r.status_code)

        t = threading.Thread(target=_run_verify)
        t.start()
        assert entered.wait(timeout=2.0)

        t0 = time.perf_counter()
        h = client.get("/api/v1/health")
        health_timings.append(time.perf_counter() - t0)
        assert h.status_code == 200

        release.set()
        t.join(timeout=5.0)
        assert verify_result_box == [200]
        assert health_timings[0] < 0.5


def test_client_disconnect_post_inference_skips_attendance_write(client: TestClient):
    emp_id = _seed_employee("REL04", "Disconnected Client")

    with (
        patch.object(VerificationPipeline, "verify_bytes") as mock_verify,
        patch("starlette.requests.Request.is_disconnected", side_effect=[False, True]),
    ):
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            attendance_type="check_in",
            challenge_kind="blink",
        )
        r = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "disc-c"},
            files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")},
            headers=_device_headers({"X-Request-ID": "disc-001"}),
        )

    assert r.status_code == 499
    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).filter_by(employee_id=emp_id).count() == 0
    finally:
        db.close()


def test_inference_exception_returns_500_cleans_temp_and_no_attendance(
    client: TestClient, tmp_path: Path
):
    _seed_employee("REL05", "Crash Guard")
    mp4_bytes = _make_mp4_bytes(tmp_path)
    tmp_dir = Path(tempfile.gettempdir())
    before = set(tmp_dir.glob("att_clip_*.mp4"))

    client.app.state.detector.detect.side_effect = RuntimeError("CUDA/CPU boom")

    ch = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=_device_headers(),
    )
    cid = ch.json()["challenge_id"]

    r = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": cid},
        files={"video": ("clip.mp4", mp4_bytes, "video/mp4")},
        headers=_device_headers({"X-Request-ID": "err-500-01"}),
    )
    assert r.status_code == 500
    assert r.json()["code"] == "INTERNAL_ERROR"
    assert isinstance(r.json()["detail"], str)

    after = set(tmp_dir.glob("att_clip_*.mp4"))
    assert after == before  # zero leaked temp files

    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 0
    finally:
        db.close()


def test_failed_liveness_never_runs_facenet_and_writes_no_attendance(
    client: TestClient, tmp_path: Path
):
    _seed_employee("REL06", "No FaceNet On Fail")
    mp4_bytes = _make_mp4_bytes(tmp_path, num_frames=40, fps=20.0)

    pts = _make_yaw_landmarks(0.0, width=160, height=120)
    eye_pts = _make_eye_landmarks(ear_open=True)
    for idx in (33, 160, 158, 133, 153, 144, 362, 385, 387, 263, 373, 380):
        pts[idx] = eye_pts[idx]
    open_lm = LandmarkFrame(points_px=pts, width=160, height=120)

    lm_mock = MagicMock()
    lm_mock.extract.return_value = open_lm
    client.app.state.landmark_extractor = lm_mock
    client.app.state.detector.detect.return_value = [
        FaceBox(x1=10, y1=10, x2=150, y2=110, conf=0.95)
    ]
    client.app.state.recognizer.embed_face.reset_mock()

    ch = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=_device_headers(),
    )
    cid = ch.json()["challenge_id"]

    r = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": cid},
        files={"video": ("clip.mp4", mp4_bytes, "video/mp4")},
        headers=_device_headers(),
    )
    assert r.status_code == 200
    assert r.json()["status"] == "rejected"
    assert r.json()["reason"] == "LIVENESS_FAILED"
    assert client.app.state.recognizer.embed_face.call_count == 0

    # Replay same challenge must return CHALLENGE_EXPIRED
    r_replay = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": cid},
        files={"video": ("clip.mp4", mp4_bytes, "video/mp4")},
        headers=_device_headers(),
    )
    assert r_replay.status_code == 200
    assert r_replay.json()["reason"] == "CHALLENGE_EXPIRED"

    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 0
        assert db.query(VerificationAttempt).count() == 2
    finally:
        db.close()


def test_detector_and_recognizer_locks_serialize_concurrent_model_calls():
    active_det = [0]
    overlap_det = [False]

    class _FakeYOLO:
        def predict(self, *args, **kwargs):
            active_det[0] += 1
            if active_det[0] > 1:
                overlap_det[0] = True
            time.sleep(0.05)
            active_det[0] -= 1
            return []

    detector = FaceDetector(_FakeYOLO(), conf=0.5, imgsz=640)  # type: ignore[arg-type]
    barrier = threading.Barrier(2)
    img = np.zeros((100, 100, 3), dtype=np.uint8)

    t1 = threading.Thread(target=lambda: (barrier.wait(timeout=3), detector.detect(img)))
    t2 = threading.Thread(target=lambda: (barrier.wait(timeout=3), detector.detect(img)))
    t1.start()
    t2.start()
    t1.join(timeout=5)
    t2.join(timeout=5)
    assert overlap_det[0] is False

    import torch

    active_rec = [0]
    overlap_rec = [False]

    class _FakeFaceNet:
        def eval(self):
            return self

        def __call__(self, tensor):
            active_rec[0] += 1
            if active_rec[0] > 1:
                overlap_rec[0] = True
            time.sleep(0.05)
            active_rec[0] -= 1
            return torch.ones((1, 512), dtype=torch.float32)

    recognizer = FaceRecognizer(_FakeFaceNet())  # type: ignore[arg-type]
    barrier2 = threading.Barrier(2)
    dummy_tensor = torch.zeros((1, 3, 160, 160), dtype=torch.float32)

    t3 = threading.Thread(
        target=lambda: (barrier2.wait(timeout=3), recognizer.get_embedding(dummy_tensor))
    )
    t4 = threading.Thread(
        target=lambda: (barrier2.wait(timeout=3), recognizer.get_embedding(dummy_tensor))
    )
    t3.start()
    t4.start()
    t3.join(timeout=5)
    t4.join(timeout=5)
    assert overlap_rec[0] is False
