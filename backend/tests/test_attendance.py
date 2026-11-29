"""Unit, API, auth, business-rule, and concurrency tests for Phase 3A attendance."""
from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.errors import AppError
from app.db.models import AttendanceRecord, Employee, VerificationAttempt
from app.services.attendance_service import (
    get_today_attendance_summary,
    record_check_in,
    record_check_out,
    to_wib_iso,
)
from app.services.liveness import LivenessResult
from app.services.verification import (
    PipelineTimings,
    VerificationPipeline,
    VerificationResult,
)
from tests.conftest import TestSessionLocal


def _device_headers(extra: dict | None = None) -> dict:
    headers = {"X-Device-Key": settings.DEVICE_API_KEY}
    if extra:
        headers.update(extra)
    return headers


def _seed_employee(code: str = "K001", name: str = "Budi Santoso", active: bool = True) -> int:
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code=code, full_name=name, is_active=active)
        db.add(emp)
        db.commit()
        db.refresh(emp)
        return emp.id
    finally:
        db.close()


def _make_valid_mp4_bytes(tmp_path: Path, num_frames: int = 20, fps: float = 20.0) -> bytes:
    path = tmp_path / "clip.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (160, 120))
    assert writer.isOpened()
    try:
        for i in range(num_frames):
            frame = np.full((120, 160, 3), (i * 10) % 255, dtype=np.uint8)
            writer.write(frame)
    finally:
        writer.release()
    return path.read_bytes()


# ---------------------------------------------------------------------------
# Unit tests: attendance_service.py
# ---------------------------------------------------------------------------


def test_service_checkin_and_checkout_rules(client: TestClient):
    emp_id = _seed_employee("K101", "Citra Lestari")
    db = TestSessionLocal()
    try:
        # Check-out before check-in fails
        with pytest.raises(AppError) as exc_not_in:
            record_check_out(db, emp_id)
        assert exc_not_in.value.code == "NOT_CHECKED_IN"
        assert exc_not_in.value.status_code == 409

        # First check-in succeeds
        rec_in = record_check_in(db, emp_id, match_distance=0.42)
        assert rec_in.check_in_at is not None
        assert rec_in.check_in_distance == pytest.approx(0.42)
        assert rec_in.check_out_at is None

        # Second check-in same day fails
        with pytest.raises(AppError) as exc_dup_in:
            record_check_in(db, emp_id)
        assert exc_dup_in.value.code == "ALREADY_CHECKED_IN"
        assert exc_dup_in.value.status_code == 409

        # First check-out succeeds
        rec_out = record_check_out(db, emp_id, match_distance=0.39)
        assert rec_out.id == rec_in.id
        assert rec_out.check_out_at is not None
        assert rec_out.check_out_distance == pytest.approx(0.39)

        # Second check-out fails
        with pytest.raises(AppError) as exc_dup_out:
            record_check_out(db, emp_id)
        assert exc_dup_out.value.code == "ALREADY_CHECKED_OUT"
        assert exc_dup_out.value.status_code == 409
    finally:
        db.close()


def test_service_wib_date_boundary_and_iso_formatting(client: TestClient):
    emp_id = _seed_employee("K102", "Dedi Pratama")
    db = TestSessionLocal()
    try:
        # 2026-11-26 16:59:59 UTC == 2026-11-26 23:59:59 +07:00 (WIB)
        ts_day1 = datetime(2026, 11, 26, 16, 59, 59, tzinfo=timezone.utc)
        rec1 = record_check_in(db, emp_id, at=ts_day1)
        assert rec1.work_date == "2026-11-26"

        # 2026-11-26 17:05:00 UTC == 2026-11-27 00:05:00 +07:00 (WIB next day)
        ts_day2 = datetime(2026, 11, 26, 17, 5, 0, tzinfo=timezone.utc)
        rec2 = record_check_in(db, emp_id, at=ts_day2)
        assert rec2.work_date == "2026-11-27"
        assert rec2.id != rec1.id

        # Naive datetime (as SQLite often returns) formats to +07:00
        naive = datetime(2026, 11, 26, 1, 0, 0)
        formatted = to_wib_iso(naive)
        assert formatted is not None
        assert formatted.endswith("+07:00")
        assert formatted.startswith("2026-11-26T08:00:00")
    finally:
        db.close()


def test_concurrent_duplicate_checkin(client: TestClient):
    emp_id = _seed_employee("K103", "Eka Wijaya")
    outcomes: list[str] = []
    lock = threading.Lock()
    barrier = threading.Barrier(2)

    def _worker() -> None:
        db = TestSessionLocal()
        try:
            barrier.wait(timeout=5)
            try:
                record_check_in(db, emp_id, match_distance=0.3)
                with lock:
                    outcomes.append("OK")
            except AppError as exc:
                with lock:
                    outcomes.append(exc.code)
        finally:
            db.close()

    t1 = threading.Thread(target=_worker)
    t2 = threading.Thread(target=_worker)
    t1.start()
    t2.start()
    t1.join(timeout=10)
    t2.join(timeout=10)

    assert sorted(outcomes) == ["ALREADY_CHECKED_IN", "OK"]


# ---------------------------------------------------------------------------
# API tests: POST /api/v1/attendance/challenge
# ---------------------------------------------------------------------------


def test_challenge_device_key_and_admin_force_kind(client: TestClient, auth_headers: dict):
    # Invalid / missing device key -> 403 DEVICE_KEY_INVALID (never 401)
    r_missing = client.post("/api/v1/attendance/challenge", json={"type": "check_in"})
    assert r_missing.status_code == 403
    assert r_missing.json()["code"] == "DEVICE_KEY_INVALID"

    r_wrong = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers={"X-Device-Key": "wrong-key"},
    )
    assert r_wrong.status_code == 403
    assert r_wrong.json()["code"] == "DEVICE_KEY_INVALID"

    # Valid device key + admin Bearer honors force_kind="blink" and "turn"
    r_blink = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in", "force_kind": "blink"},
        headers=_device_headers(auth_headers),
    )
    assert r_blink.status_code == 200
    body_blink = r_blink.json()
    assert body_blink["kind"] == "blink"
    assert body_blink["sequence"] is None
    assert body_blink["window_seconds"] >= 1
    assert body_blink["expires_at"].endswith("+07:00")

    r_turn = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_out", "force_kind": "turn"},
        headers=_device_headers(auth_headers),
    )
    assert r_turn.status_code == 200
    body_turn = r_turn.json()
    assert body_turn["kind"] == "turn"
    assert body_turn["sequence"] in (["left", "right"], ["right", "left"])

    # Without Bearer, force_kind is silently ignored -> 200
    r_no_auth = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in", "force_kind": "blink"},
        headers=_device_headers(),
    )
    assert r_no_auth.status_code == 200
    assert "challenge_id" in r_no_auth.json()

    # With expired/invalid Bearer AND force_kind -> 401
    r_bad_jwt_force = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in", "force_kind": "blink"},
        headers=_device_headers({"Authorization": "Bearer bad.jwt.token"}),
    )
    assert r_bad_jwt_force.status_code == 401

    # With broken Bearer AND NO force_kind -> kiosk unaffected (200)
    r_bad_jwt_kiosk = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=_device_headers({"Authorization": "Bearer bad.jwt.token"}),
    )
    assert r_bad_jwt_kiosk.status_code == 200


# ---------------------------------------------------------------------------
# API tests: POST /api/v1/attendance/verify
# ---------------------------------------------------------------------------


def test_verify_auth_validation_and_file_guards(client: TestClient, auth_headers: dict):
    # Bad device key -> 403
    r = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": "abc"},
        files={"video": ("clip.mp4", b"0" * 64, "video/mp4")},
        headers={"X-Device-Key": "wrong"},
    )
    assert r.status_code == 403
    assert r.json()["code"] == "DEVICE_KEY_INVALID"

    # dry_run without Bearer -> 403 ADMIN_REQUIRED
    r_dry_no_auth = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": "abc", "dry_run": "true"},
        files={"video": ("clip.mp4", b"0" * 64, "video/mp4")},
        headers=_device_headers(),
    )
    assert r_dry_no_auth.status_code == 403
    assert r_dry_no_auth.json()["code"] == "ADMIN_REQUIRED"

    # Trial metadata without Bearer -> 403 ADMIN_REQUIRED
    r_trial_no_auth = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": "abc", "scenario": "PRINT"},
        files={"video": ("clip.mp4", b"0" * 64, "video/mp4")},
        headers=_device_headers(),
    )
    assert r_trial_no_auth.status_code == 403
    assert r_trial_no_auth.json()["code"] == "ADMIN_REQUIRED"

    # dry_run with broken Bearer -> 401 TOKEN_INVALID
    r_dry_bad_jwt = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": "abc", "dry_run": "true"},
        files={"video": ("clip.mp4", b"0" * 64, "video/mp4")},
        headers=_device_headers({"Authorization": "Bearer invalid.token"}),
    )
    assert r_dry_bad_jwt.status_code == 401

    # Invalid enum metadata -> 422 VALIDATION_ERROR with string detail
    r_bad_enum = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": "abc", "dry_run": "true", "scenario": "FAKE_SCENARIO"},
        files={"video": ("clip.mp4", b"0" * 64, "video/mp4")},
        headers=_device_headers(auth_headers),
    )
    assert r_bad_enum.status_code == 422
    assert r_bad_enum.json()["code"] == "VALIDATION_ERROR"
    assert isinstance(r_bad_enum.json()["detail"], str)

    # Unsupported file extension/MIME -> 415 VIDEO_UNSUPPORTED
    r_mime = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": "abc"},
        files={"video": ("photo.jpg", b"\xff\xd8\xff", "image/jpeg")},
        headers=_device_headers(),
    )
    assert r_mime.status_code == 415
    assert r_mime.json()["code"] == "VIDEO_UNSUPPORTED"


def test_verify_checkin_checkout_duplicate_and_dry_run(
    client: TestClient, auth_headers: dict
):
    emp_id = _seed_employee("K201", "Farhan Hakim")
    timings = PipelineTimings(
        decode_ms=50, yolo_ms=300, landmarks_ms=250, liveness_ms=5, facenet_ms=80, match_ms=5, total_ms=690, effective_fps=25.0
    )

    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        # 1. Successful check-in (even with broken Bearer in kiosk mode)
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.45,
            consistency_max_dist=0.18,
            attendance_type="check_in",
            challenge_kind="blink",
            liveness=LivenessResult(passed=True, challenge_kind="blink", reason=None, events=(1.2,)),
            timings=timings,
        )
        r1 = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c1", "note": "undefined", "subject_employee_id": ""},
            files={"video": ("clip.mp4", b"dummy-mp4-bytes", "video/mp4")},
            headers=_device_headers({"Authorization": "Bearer expired.or.bad"}),
        )
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["status"] == "accepted"
        assert b1["reason"] is None
        assert b1["employee"] == {"id": emp_id, "full_name": "Farhan Hakim", "employee_code": "K201"}
        assert b1["attendance"]["type"] == "check_in"
        assert b1["attendance"]["at"].endswith("+07:00")

        # 2. Duplicate check-in -> rejected ALREADY_CHECKED_IN, NO employee leak!
        r2 = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c2"},
            files={"video": ("clip.mp4", b"dummy-mp4-bytes", "video/mp4")},
            headers=_device_headers(),
        )
        assert r2.status_code == 200
        b2 = r2.json()
        assert b2["status"] == "rejected"
        assert b2["reason"] == "ALREADY_CHECKED_IN"
        assert b2["employee"] is None
        assert b2["attendance"] is None

        # 3. dry_run=true with admin Bearer bypasses ALREADY_CHECKED_IN & records trial
        r_dry = client.post(
            "/api/v1/attendance/verify",
            data={
                "challenge_id": "c3",
                "dry_run": "true",
                "scenario": "REAL",
                "variant": "REPEAT_1",
                "lighting": "BRIGHT",
                "distance_cm": "50",
                "subject_employee_id": str(emp_id),
                "note": "trial #1",
            },
            files={"video": ("clip.mp4", b"dummy-mp4-bytes", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
        assert r_dry.status_code == 200
        bdry = r_dry.json()
        assert bdry["status"] == "accepted"
        assert bdry["debug"] is not None
        assert bdry["debug"]["timings"]["total_ms"] == 690

        # 4. Check-out succeeds
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.41,
            consistency_max_dist=0.15,
            attendance_type="check_out",
            challenge_kind="turn",
            liveness=LivenessResult(passed=True, challenge_kind="turn", reason=None, events=(0.8, 2.1)),
            timings=timings,
        )
        r_out = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c4"},
            files={"video": ("clip.mp4", b"dummy-mp4-bytes", "video/mp4")},
            headers=_device_headers(),
        )
        assert r_out.status_code == 200
        bout = r_out.json()
        assert bout["status"] == "accepted"
        assert bout["attendance"]["type"] == "check_out"

        # 5. Second check-out rejected ALREADY_CHECKED_OUT
        r_out2 = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c5"},
            files={"video": ("clip.mp4", b"dummy-mp4-bytes", "video/mp4")},
            headers=_device_headers(),
        )
        assert r_out2.status_code == 200
        assert r_out2.json()["status"] == "rejected"
        assert r_out2.json()["reason"] == "ALREADY_CHECKED_OUT"
        assert r_out2.json()["employee"] is None

    # Verify DB state: 1 attendance record + 5 verification attempts
    db = TestSessionLocal()
    try:
        records = db.query(AttendanceRecord).filter_by(employee_id=emp_id).all()
        assert len(records) == 1
        assert records[0].check_in_at is not None
        assert records[0].check_out_at is not None

        attempts = db.query(VerificationAttempt).order_by(VerificationAttempt.id.asc()).all()
        assert len(attempts) == 5
        trial_attempt = attempts[2]
        assert trial_attempt.is_trial is True
        assert trial_attempt.scenario == "REAL"
        assert trial_attempt.variant == "REPEAT_1"
        assert trial_attempt.lighting == "BRIGHT"
        assert trial_attempt.distance_cm == 50
        assert trial_attempt.subject_employee_id == emp_id
        assert trial_attempt.note == "trial #1"
        parsed_metrics = json.loads(trial_attempt.metrics_json or "{}")
        assert parsed_metrics["total_ms"] == 690
    finally:
        db.close()


@pytest.mark.parametrize(
    ("reason", "expected_valid_trial"),
    [
        ("NO_FACE", True),
        ("MULTIPLE_FACES", True),
        ("LIVENESS_FAILED", True),
        ("FACE_INCONSISTENT", True),
        ("FACE_NOT_REGISTERED", True),
        ("CHALLENGE_EXPIRED", False),
        ("VIDEO_INVALID", False),
    ],
)
def test_verify_pipeline_rejections_and_trial_validity(
    client: TestClient, auth_headers: dict, reason: str, expected_valid_trial: bool
):
    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        mock_verify.return_value = VerificationResult(
            accepted=False,
            reason=reason,  # type: ignore[arg-type]
            attendance_type="check_in",
            challenge_kind="blink",
            is_valid_trial=expected_valid_trial,
        )
        resp = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c-rej", "dry_run": "true", "scenario": "PRINT"},
            files={"video": ("clip.mp4", b"dummy", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "rejected"
        assert body["reason"] == reason
        assert body["employee"] is None
        assert body["attendance"] is None

    db = TestSessionLocal()
    try:
        attempt = db.query(VerificationAttempt).first()
        assert attempt is not None
        assert attempt.accepted is False
        assert attempt.reason == reason
        assert attempt.is_valid_trial is expected_valid_trial
    finally:
        db.close()


def test_verify_inactive_employee_rejected_and_not_checked_in(client: TestClient):
    active_id = _seed_employee("K301", "Gita Permata", active=True)
    inactive_id = _seed_employee("K302", "Hendra Nonaktif", active=False)

    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        # Inactive employee matched by stale cache -> rejected FACE_NOT_REGISTERED
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=inactive_id,
            attendance_type="check_in",
            challenge_kind="blink",
        )
        r_inact = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c-inact"},
            files={"video": ("clip.mp4", b"dummy", "video/mp4")},
            headers=_device_headers(),
        )
        assert r_inact.status_code == 200
        assert r_inact.json()["status"] == "rejected"
        assert r_inact.json()["reason"] == "FACE_NOT_REGISTERED"
        assert r_inact.json()["employee"] is None

        # Check-out before check-in -> rejected NOT_CHECKED_IN
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=active_id,
            attendance_type="check_out",
            challenge_kind="blink",
        )
        r_no_in = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c-noin"},
            files={"video": ("clip.mp4", b"dummy", "video/mp4")},
            headers=_device_headers(),
        )
        assert r_no_in.status_code == 200
        assert r_no_in.json()["status"] == "rejected"
        assert r_no_in.json()["reason"] == "NOT_CHECKED_IN"
        assert r_no_in.json()["employee"] is None


def test_verify_challenge_replay_real_store(client: TestClient, tmp_path: Path):
    # Test real ChallengeStore replay protection through HTTP endpoints
    mp4_bytes = _make_valid_mp4_bytes(tmp_path)
    r_ch = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=_device_headers(),
    )
    assert r_ch.status_code == 200
    cid = r_ch.json()["challenge_id"]

    # Configure mocked detector/landmarks so pipeline returns NO_FACE cleanly
    client.app.state.detector.detect.return_value = []  # type: ignore[attr-defined]

    r_first = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": cid},
        files={"video": ("clip.mp4", mp4_bytes, "video/mp4")},
        headers=_device_headers(),
    )
    assert r_first.status_code == 200
    assert r_first.json()["reason"] == "NO_FACE"

    # Reusing the same challenge_id must return CHALLENGE_EXPIRED
    r_second = client.post(
        "/api/v1/attendance/verify",
        data={"challenge_id": cid},
        files={"video": ("clip.mp4", mp4_bytes, "video/mp4")},
        headers=_device_headers(),
    )
    assert r_second.status_code == 200
    assert r_second.json()["status"] == "rejected"
    assert r_second.json()["reason"] == "CHALLENGE_EXPIRED"


def test_verify_rate_limit_exempts_admin(client: TestClient, auth_headers: dict, monkeypatch):
    monkeypatch.setattr(settings, "VERIFY_RATE_LIMIT_PER_MIN", 2)

    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        mock_verify.return_value = VerificationResult(
            accepted=False,
            reason="NO_FACE",
            attendance_type="check_in",
            challenge_kind="blink",
        )
        for _ in range(2):
            ok = client.post(
                "/api/v1/attendance/verify",
                data={"challenge_id": "c-rl"},
                files={"video": ("clip.mp4", b"dummy", "video/mp4")},
                headers=_device_headers(),
            )
            assert ok.status_code == 200

        blocked = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c-rl"},
            files={"video": ("clip.mp4", b"dummy", "video/mp4")},
            headers=_device_headers(),
        )
        assert blocked.status_code == 429
        assert blocked.json()["code"] == "RATE_LIMITED"

        # Admin request bypasses IP rate limit
        admin_ok = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "c-rl"},
            files={"video": ("clip.mp4", b"dummy", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
        assert admin_ok.status_code == 200


# ---------------------------------------------------------------------------
# API tests: GET /api/v1/attendance/today
# ---------------------------------------------------------------------------


def test_today_attendance_endpoint(client: TestClient):
    emp_active_in = _seed_employee("K401", "Indra Aktif", active=True)
    emp_active_none = _seed_employee("K402", "Joko Belum", active=True)
    _seed_employee("K403", "Kiki Nonaktif", active=False)

    db = TestSessionLocal()
    try:
        record_check_in(db, emp_active_in, match_distance=0.35)
        summary = get_today_attendance_summary(db)
        assert len(summary) == 2
    finally:
        db.close()

    r_bad = client.get("/api/v1/attendance/today", headers={"X-Device-Key": "wrong"})
    assert r_bad.status_code == 403

    r_ok = client.get("/api/v1/attendance/today", headers=_device_headers())
    assert r_ok.status_code == 200
    items = r_ok.json()
    assert len(items) == 2
    by_id = {item["employee_id"]: item for item in items}
    assert emp_active_in in by_id
    assert emp_active_none in by_id
    assert by_id[emp_active_in]["check_in_at"].endswith("+07:00")
    assert by_id[emp_active_in]["check_out_at"] is None
    assert by_id[emp_active_none]["check_in_at"] is None
    assert by_id[emp_active_none]["check_out_at"] is None

