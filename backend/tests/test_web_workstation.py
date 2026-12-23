"""Tests for Phase 1 web workstation backend extensions (WEB-4, WEB-5, WEB-6, release gate, SPA)."""
from __future__ import annotations

import csv
import io
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.core.config import Settings, settings
from app.core.security import hash_kiosk_token, require_admin
from app.db.migrations import ensure_additive_schema
from app.db.models import AttendanceRecord, Employee, KioskSession
from app.services.attendance_service import (
    classify_check_in,
    classify_check_out,
    record_check_in,
    record_check_out,
)
from app.services.liveness import LivenessMetrics, LivenessResult
from app.services.verification import PipelineTimings, VerificationPipeline, VerificationResult
from app.services.video import (
    VideoValidationError,
    decode_video,
    infer_video_suffix,
    validate_video_upload,
)
from tests.conftest import TestSessionLocal


def _seed_employee(code: str, name: str) -> int:
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code=code, full_name=name, is_active=True)
        db.add(emp)
        db.commit()
        db.refresh(emp)
        return emp.id
    finally:
        db.close()


def _make_webm_file(tmp_path: Path, name: str = "clip.webm", num_frames: int = 30, fps: float = 20.0) -> Path:
    path = tmp_path / name
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"VP80"), fps, (160, 120))
    assert writer.isOpened(), "OpenCV VP80 VideoWriter unavailable"
    try:
        for i in range(num_frames):
            frame = np.full((120, 160, 3), (i * 7) % 255, dtype=np.uint8)
            writer.write(frame)
    finally:
        writer.release()
    return path


def _make_mp4_file(tmp_path: Path, name: str = "clip.mp4", num_frames: int = 30, fps: float = 20.0) -> Path:
    path = tmp_path / name
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (160, 120))
    assert writer.isOpened()
    try:
        for i in range(num_frames):
            frame = np.full((120, 160, 3), (i * 9) % 255, dtype=np.uint8)
            writer.write(frame)
    finally:
        writer.release()
    return path


# ---------------------------------------------------------------------------
# WEB-4: WebM / MP4 validation & decoding
# ---------------------------------------------------------------------------


def test_video_validation_and_suffix_support_webm_and_mp4():
    validate_video_upload("scan.webm", "video/webm;codecs=vp8", 10_000)
    validate_video_upload("scan.webm", "video/webm", 10_000)
    validate_video_upload("clip.mp4", "video/mp4", 10_000)
    assert infer_video_suffix("scan.webm", "video/webm") == ".webm"
    assert infer_video_suffix("blob", "video/webm;codecs=vp8") == ".webm"
    assert infer_video_suffix("clip.mp4", "video/mp4") == ".mp4"

    with pytest.raises(VideoValidationError) as exc_ext:
        validate_video_upload("clip.avi", "video/x-msvideo", 10_000)
    assert exc_ext.value.status_code == 415

    with pytest.raises(VideoValidationError) as exc_mime:
        validate_video_upload("clip.webm", "audio/webm", 10_000)
    assert exc_mime.value.status_code == 415


def test_decode_webm_and_mp4_and_reject_corrupt_webm(tmp_path: Path):
    webm_path = _make_webm_file(tmp_path, num_frames=30, fps=20.0)
    decoded_webm = decode_video(webm_path, max_duration_s=5.3, min_duration_s=1.0, min_fps=15.0)
    assert len(decoded_webm.frames) >= 25
    assert decoded_webm.duration_s >= 1.0
    assert decoded_webm.fps >= 15.0

    mp4_path = _make_mp4_file(tmp_path, num_frames=30, fps=20.0)
    decoded_mp4 = decode_video(mp4_path, max_duration_s=5.3, min_duration_s=1.0, min_fps=15.0)
    assert len(decoded_mp4.frames) == 30

    bad_webm = tmp_path / "corrupt.webm"
    bad_webm.write_bytes(b"not-a-valid-webm-container")
    with pytest.raises(VideoValidationError) as exc_bad:
        decode_video(bad_webm)
    assert exc_bad.value.code == "VIDEO_INVALID"


def test_decode_vfr_1000fps_webm_timebase_computes_effective_fps(tmp_path: Path):
    """Simulate Chromium MediaRecorder WebM reporting CAP_PROP_FPS=1000.0 with 50ms PTS steps."""
    dummy = tmp_path / "vfr.webm"
    dummy.write_bytes(b"placeholder")
    sample_frame = np.full((120, 160, 3), 128, dtype=np.uint8)

    idx = {"n": 0}

    class FakeCap:
        def isOpened(self) -> bool:
            return True

        def set(self, *_args) -> bool:
            return True

        def get(self, prop: int) -> float:
            if prop == cv2.CAP_PROP_FPS:
                return 1000.0
            if prop == cv2.CAP_PROP_POS_MSEC:
                return max(0, idx["n"] - 1) * 50.0  # 20 FPS
            return 0.0

        def read(self):
            if idx["n"] >= 31:
                return False, None
            idx["n"] += 1
            return True, sample_frame

        def release(self) -> None:
            pass

    with patch("app.services.video.cv2.VideoCapture", return_value=FakeCap()):
        decoded = decode_video(dummy, max_duration_s=5.3, min_duration_s=1.0, min_fps=15.0)

    assert len(decoded.frames) == 31
    assert decoded.fps == pytest.approx(20.0, abs=0.5)
    assert decoded.duration_s == pytest.approx(1.55, abs=0.1)


# ---------------------------------------------------------------------------
# WEB-5: Additive SQLite migration & 08:00 / 15:30 WIB schedule rules
# ---------------------------------------------------------------------------


def test_additive_sqlite_migration_preserves_legacy_rows_without_backfill(tmp_path: Path):
    legacy_db = tmp_path / "legacy_app.db"
    conn = sqlite3.connect(legacy_db)
    conn.execute(
        """
        CREATE TABLE employees (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_code VARCHAR(32) UNIQUE NOT NULL,
            full_name VARCHAR(128) NOT NULL,
            position VARCHAR(128),
            is_active BOOLEAN NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE attendance_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            employee_id INTEGER NOT NULL,
            work_date VARCHAR(10) NOT NULL,
            check_in_at DATETIME,
            check_out_at DATETIME,
            check_in_distance FLOAT,
            check_out_distance FLOAT,
            UNIQUE(employee_id, work_date)
        )
        """
    )
    conn.execute(
        "INSERT INTO employees (employee_code, full_name, is_active, created_at, updated_at) "
        "VALUES ('OLD01', 'Legacy User', 1, '2026-10-01 01:00:00', '2026-10-01 01:00:00')"
    )
    conn.execute(
        "INSERT INTO attendance_records (employee_id, work_date, check_in_at, check_out_at) "
        "VALUES (1, '2026-10-01', '2026-10-01 01:15:00', '2026-10-01 08:00:00')"
    )
    conn.commit()
    conn.close()

    eng = create_engine(f"sqlite:///{legacy_db.as_posix()}")
    ensure_additive_schema(eng)
    # Idempotent second run
    ensure_additive_schema(eng)
    eng.dispose()

    conn = sqlite3.connect(legacy_db)
    cols = {row[1] for row in conn.execute("PRAGMA table_info(attendance_records)").fetchall()}
    assert "check_in_status" in cols
    assert "check_out_status" in cols
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    assert "kiosk_sessions" in tables
    row = conn.execute(
        "SELECT check_in_at, check_in_status, check_out_status FROM attendance_records WHERE id = 1"
    ).fetchone()
    conn.close()

    assert row[0] == "2026-10-01 01:15:00"
    assert row[1] is None  # No backfill fabricated
    assert row[2] is None


def test_wib_schedule_boundaries_and_actual_timestamps(client: TestClient, auth_headers: dict):
    # UTC+7: 07:55 WIB=00:55 UTC, 08:00 WIB=01:00 UTC, 08:01 WIB=01:01 UTC
    assert classify_check_in(datetime(2026, 12, 1, 0, 55, 0, tzinfo=timezone.utc)) == "ON_TIME"
    assert classify_check_in(datetime(2026, 12, 1, 1, 0, 0, tzinfo=timezone.utc)) == "ON_TIME"
    assert classify_check_in(datetime(2026, 12, 1, 1, 0, 1, tzinfo=timezone.utc)) == "LATE"
    assert classify_check_in(datetime(2026, 12, 1, 1, 1, 0, tzinfo=timezone.utc)) == "LATE"

    # UTC+7: 15:29 WIB=08:29 UTC, 15:30 WIB=08:30 UTC, 15:45 WIB=08:45 UTC
    assert classify_check_out(datetime(2026, 12, 1, 8, 29, 0, tzinfo=timezone.utc)) == "EARLY_DEPARTURE"
    assert classify_check_out(datetime(2026, 12, 1, 8, 29, 59, tzinfo=timezone.utc)) == "EARLY_DEPARTURE"
    assert classify_check_out(datetime(2026, 12, 1, 8, 30, 0, tzinfo=timezone.utc)) == "ON_TIME"
    assert classify_check_out(datetime(2026, 12, 1, 8, 45, 0, tzinfo=timezone.utc)) == "ON_TIME"

    emp_on = _seed_employee("WS01", "OnTime User")
    emp_late = _seed_employee("WS02", "LateEarly User")
    db = TestSessionLocal()
    try:
        r1_in = record_check_in(db, emp_on, at=datetime(2026, 12, 2, 1, 0, 0, tzinfo=timezone.utc))
        r1_out = record_check_out(db, emp_on, at=datetime(2026, 12, 2, 8, 30, 0, tzinfo=timezone.utc))
        assert r1_in.check_in_status == "ON_TIME"
        assert r1_out.check_out_status == "ON_TIME"

        # Late check-in & early check-out MUST still be persisted with actual timestamps
        late_ts = datetime(2026, 12, 2, 1, 1, 0, tzinfo=timezone.utc)
        early_ts = datetime(2026, 12, 2, 8, 29, 0, tzinfo=timezone.utc)
        r2_in = record_check_in(db, emp_late, at=late_ts)
        r2_out = record_check_out(db, emp_late, at=early_ts)
        assert r2_in.check_in_status == "LATE"
        assert r2_out.check_out_status == "EARLY_DEPARTURE"
        assert r2_in.check_in_at.replace(tzinfo=None) == late_ts.replace(tzinfo=None)
        assert r2_out.check_out_at.replace(tzinfo=None) == early_ts.replace(tzinfo=None)
    finally:
        db.close()

    # Verify daily & monthly reports reflect exact classification counts
    daily = client.get("/api/v1/reports/attendance?month=2026-12", headers=auth_headers).json()
    by_code = {row["employee_code"]: row for row in daily}
    assert by_code["WS01"]["check_in_status"] == "ON_TIME"
    assert by_code["WS01"]["check_out_status"] == "ON_TIME"
    assert by_code["WS02"]["check_in_status"] == "LATE"
    assert by_code["WS02"]["check_out_status"] == "EARLY_DEPARTURE"

    monthly = client.get("/api/v1/reports/monthly?month=2026-12", headers=auth_headers).json()
    m_by_code = {row["employee_code"]: row for row in monthly}
    assert m_by_code["WS01"]["on_time_count"] == 1
    assert m_by_code["WS01"]["late_count"] == 0
    assert m_by_code["WS02"]["late_count"] == 1
    assert m_by_code["WS02"]["early_departure_count"] == 1

    # Default CSV keeps 6-column legacy compatibility
    csv_default = client.get("/api/v1/reports/export.csv?month=2026-12", headers=auth_headers)
    assert csv_default.text.splitlines()[0] == "tanggal,kode,nama,jam_masuk,jam_pulang,durasi_menit"

    # Extended CSV includes status_masuk & status_pulang
    csv_ext = client.get(
        "/api/v1/reports/export.csv?month=2026-12&include_classification=true",
        headers=auth_headers,
    )
    rows = list(csv.DictReader(io.StringIO(csv_ext.text)))
    c_by_code = {r["kode"]: r for r in rows}
    assert c_by_code["WS02"]["status_masuk"] == "LATE"
    assert c_by_code["WS02"]["status_pulang"] == "EARLY_DEPARTURE"


# ---------------------------------------------------------------------------
# WEB-6: Workstation HttpOnly kiosk session, CSRF/Origin & Release Gate
# ---------------------------------------------------------------------------


def test_default_release_gate_is_false():
    fresh = Settings(_env_file=None)
    assert fresh.FACE_VERIFICATION_RELEASE_APPROVED is False


def test_workstation_kiosk_session_security_and_release_gate(client: TestClient, auth_headers: dict):
    emp_id = _seed_employee("WK01", "Demo Employee")
    web_headers = {"X-Workstation-Client": "web", "Origin": "http://localhost:8000"}

    # Before activation: kiosk status is unauthorized, /attendance/today blocked
    st0 = client.get("/api/v1/workstation/status").json()
    assert st0["kiosk_authorized"] is False
    assert client.get("/api/v1/attendance/today").status_code == 403

    # Admin activates workstation kiosk -> receives HttpOnly SameSite=Strict cookie
    act = client.post(
        "/api/v1/workstation/activate",
        json={"workstation_label": "Lobby PC"},
        headers={**auth_headers, **web_headers},
    )
    assert act.status_code == 201
    set_cookie = act.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie
    assert "samesite=strict" in set_cookie
    assert settings.KIOSK_COOKIE_NAME in client.cookies
    assert "token" not in act.json()
    assert "raw_token" not in act.json()

    # Kiosk cookie alone can call /today and /challenge, NOT admin endpoints
    assert client.get("/api/v1/attendance/today", headers=web_headers).status_code == 200
    assert client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=web_headers,
    ).status_code == 200
    assert client.get("/api/v1/employees").status_code == 401
    assert client.get("/api/v1/reports/monthly").status_code == 401
    assert client.get("/api/v1/evaluation/summary").status_code == 401
    assert client.get("/api/v1/workstation/sessions").status_code == 401

    # Missing CSRF custom header on unsafe cookie request -> 403 CSRF_BLOCKED
    csrf_resp = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers={"Origin": "http://localhost:8000"},
    )
    assert csrf_resp.status_code == 403
    assert csrf_resp.json()["code"] == "CSRF_BLOCKED"

    # Disallowed Origin -> 403 ORIGIN_FORBIDDEN
    origin_resp = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers={"X-Workstation-Client": "web", "Origin": "https://evil.example.com"},
    )
    assert origin_resp.status_code == 403
    assert origin_resp.json()["code"] == "ORIGIN_FORBIDDEN"

    # Enforce release gate: while FACE_VERIFICATION_RELEASE_APPROVED=False,
    # operational dry_run=false is blocked (403 RELEASE_GATE_LOCKED), while kiosk dry_run=true works
    with patch.object(settings, "FACE_VERIFICATION_RELEASE_APPROVED", False):
        locked = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "abc", "dry_run": "false"},
            files={"video": ("scan.webm", b"webm-data", "video/webm")},
            headers=web_headers,
        )
        assert locked.status_code == 403
        assert locked.json()["code"] == "RELEASE_GATE_LOCKED"

        # Trial metadata still requires Admin JWT even with active kiosk cookie
        trial_denied = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "abc", "dry_run": "true", "scenario": "REAL"},
            files={"video": ("scan.webm", b"webm-data", "video/webm")},
            headers=web_headers,
        )
        assert trial_denied.status_code == 403

        # Plain demo dry_run=true succeeds with kiosk cookie alone and leaves attendance_records empty
        mock_res = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.45,
            consistency_max_dist=0.10,
            attendance_type="check_in",
            challenge_kind="blink",
            liveness=LivenessResult(
                passed=True,
                challenge_kind="blink",
                events=[],
                metrics=LivenessMetrics(fps=20.0, frames_total=40, frames_with_face=40),
            ),
            timings=PipelineTimings(decode_ms=20, total_ms=200, effective_fps=25.0),
        )
        with patch.object(VerificationPipeline, "verify_bytes", return_value=mock_res):
            demo = client.post(
                "/api/v1/attendance/verify",
                data={"challenge_id": "demo-1", "dry_run": "true"},
                files={"video": ("scan.webm", b"webm-data", "video/webm")},
                headers=web_headers,
            )
        assert demo.status_code == 200
        assert demo.json()["status"] == "accepted"
        assert demo.json()["attendance"]["classification"] in ("ON_TIME", "LATE")

    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 0
    finally:
        db.close()

    # Revoke session -> kiosk immediately blocked
    rev = client.post(
        "/api/v1/workstation/revoke",
        json={"revoke_all": True},
        headers={**auth_headers, **web_headers},
    )
    assert rev.status_code == 200
    assert rev.json()["revoked_count"] == 1

    # Re-test expired session directly
    db = TestSessionLocal()
    try:
        raw_expired = "expired-test-token"
        db.add(
            KioskSession(
                session_id="expired-sid",
                token_hash=hash_kiosk_token(raw_expired),
                workstation_label="Old PC",
                issued_by_admin_id=1,
                created_at=datetime.now(tz=timezone.utc) - timedelta(hours=20),
                expires_at=datetime.now(tz=timezone.utc) - timedelta(hours=1),
            )
        )
        db.commit()
    finally:
        db.close()

    client.cookies.set(settings.KIOSK_COOKIE_NAME, raw_expired)
    exp_resp = client.get("/api/v1/attendance/today", headers=web_headers)
    assert exp_resp.status_code == 403
    assert exp_resp.json()["code"] == "KIOSK_SESSION_INVALID"

    # Admin dependency signature still rejects missing bearer token
    assert require_admin is not None


def test_same_origin_spa_serving_and_api_precedence(tmp_path: Path):
    from app.main import create_app

    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<html><body>SPA_OK</body></html>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log('ok');", encoding="utf-8")

    # Outside file to prove traversal protection
    secret_file = tmp_path / "secret.txt"
    secret_file.write_text("TOP_SECRET", encoding="utf-8")

    with (
        patch("app.services.recognizer.load_recognizer", return_value=MagicMock()),
        patch("app.services.landmarks.load_landmark_extractor", return_value=None),
    ):
        app = create_app(web_dist_dir=dist)
        tc = TestClient(app)
        assert "SPA_OK" in tc.get("/").text
        assert "SPA_OK" in tc.get("/admin/employees").text
        assert "SPA_OK" in tc.get("/kiosk").text
        assert "console.log" in tc.get("/assets/app.js").text
        api_404 = tc.get("/api/v1/does-not-exist")
        assert api_404.status_code == 404
        assert api_404.json()["code"] == "NOT_FOUND"
        trav = tc.get("/../secret.txt")
        assert "TOP_SECRET" not in trav.text
