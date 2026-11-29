"""End-to-end backend contract and full lifecycle tests aligned with frontend/src/api/types.ts."""
from __future__ import annotations

import csv
import io
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.core.config import settings
from app.services.detector import FaceBox
from app.services.landmarks import LandmarkFrame
from app.services.liveness import LivenessMetrics, LivenessResult
from app.services.verification import (
    PipelineTimings,
    VerificationPipeline,
    VerificationResult,
)


def _device_headers(extra: dict | None = None) -> dict:
    headers = {"X-Device-Key": settings.DEVICE_API_KEY}
    if extra:
        headers.update(extra)
    return headers


def _make_jpeg_bytes() -> bytes:
    rng = np.random.default_rng(7)
    arr = rng.integers(0, 256, size=(240, 240, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", arr)
    assert ok
    return buf.tobytes()


def test_full_fe_be_contract_lifecycle(
    client: TestClient, auth_headers: dict, tmp_path: Path
):
    # 1. Admin auth verification (GET /auth/me matching AuthMeResponse)
    me_resp = client.get("/api/v1/auth/me", headers=auth_headers)
    assert me_resp.status_code == 200
    me = me_resp.json()
    assert isinstance(me["id"], int)
    assert me["username"] == "testadmin"

    # 2. Create employee (POST /employees matching Employee)
    create_resp = client.post(
        "/api/v1/employees",
        json={"employee_code": "EMP001", "full_name": "Agus Wijaya", "position": "Teknisi"},
        headers=auth_headers,
    )
    assert create_resp.status_code == 201
    emp = create_resp.json()
    emp_id = emp["id"]
    assert emp["employee_code"] == "EMP001"
    assert emp["full_name"] == "Agus Wijaya"
    assert emp["position"] == "Teknisi"
    assert emp["is_active"] is True
    assert emp["face_registered"] is False
    assert emp["face_samples"] == 0

    # 3. Edit, soft-delete, filter inactive, and reactivate (Step 3B flow)
    patch_resp = client.patch(
        f"/api/v1/employees/{emp_id}",
        json={"full_name": "Agus Wijaya Updated", "position": ""},
        headers=auth_headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["position"] == ""

    del_resp = client.delete(f"/api/v1/employees/{emp_id}", headers=auth_headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["is_active"] is False

    inactive_list = client.get("/api/v1/employees?active=false", headers=auth_headers)
    assert inactive_list.status_code == 200
    assert [e["id"] for e in inactive_list.json()] == [emp_id]

    react_resp = client.patch(
        f"/api/v1/employees/{emp_id}",
        json={"is_active": True},
        headers=auth_headers,
    )
    assert react_resp.status_code == 200
    assert react_resp.json()["is_active"] is True

    # 4. Register 5 poses with Indonesian FE labels (matching RegisterFaceResponse)
    poses = [
        "Depan",
        "Sedikit ke kiri",
        "Sedikit ke kanan",
        "Sedikit ke atas",
        "Sedikit ke bawah",
    ]
    jpg_bytes = _make_jpeg_bytes()
    unit_vec = np.ones(512, dtype=np.float32)
    unit_vec /= np.linalg.norm(unit_vec)

    client.app.state.detector.detect.return_value = [
        FaceBox(x1=20, y1=20, x2=220, y2=220, conf=0.95)
    ]
    client.app.state.recognizer.embed_face.return_value = unit_vec

    parts: list = [
        ("images", (f"face_{i}.jpg", jpg_bytes, "image/jpeg"))
        for i in range(len(poses))
    ]
    parts += [("poses", (None, pose)) for pose in poses]
    parts.append(("replace", (None, "true")))
    reg_resp = client.post(
        f"/api/v1/employees/{emp_id}/face",
        files=parts,
        headers=auth_headers,
    )
    assert reg_resp.status_code == 200
    reg = reg_resp.json()
    assert reg["registered"] is True
    assert reg["valid_count"] == 5
    assert [r["pose"] for r in reg["results"]] == poses
    assert all(r["ok"] is True for r in reg["results"])

    # 5. Retrieve employee & face info (FaceInfoResponse)
    emp_detail = client.get(f"/api/v1/employees/{emp_id}", headers=auth_headers).json()
    assert emp_detail["face_registered"] is True
    assert emp_detail["face_samples"] == 5

    face_info = client.get(f"/api/v1/employees/{emp_id}/face", headers=auth_headers).json()
    assert face_info["count"] == 5
    assert isinstance(face_info["updated_at"], str) and len(face_info["updated_at"]) > 0
    assert len(face_info["poses"]) == 5

    # 6. Challenge generation (POST /attendance/challenge matching ChallengeResponse)
    ch_resp = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in", "force_kind": "blink"},
        headers=_device_headers(auth_headers),
    )
    assert ch_resp.status_code == 200
    ch = ch_resp.json()
    assert ch["kind"] == "blink"
    assert ch["sequence"] is None
    assert isinstance(ch["instruction"], str)
    assert isinstance(ch["window_seconds"], int)
    assert ch["expires_at"].endswith("+07:00")

    # 7. Evaluation dry-run verification (Step 5.7 + 5.12-5.14)
    timings = PipelineTimings(
        decode_ms=40, yolo_ms=400, landmarks_ms=300, liveness_ms=3, facenet_ms=90, match_ms=2, total_ms=835, effective_fps=27.5
    )
    live_ok = LivenessResult(
        passed=True,
        challenge_kind="blink",
        events=[{"t": 1.0}],
        metrics=LivenessMetrics(fps=30.0, frames_total=120, frames_with_face=119),
    )
    _ = LandmarkFrame  # reference keeps import explicit
    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.38,
            consistency_max_dist=0.12,
            attendance_type="check_in",
            challenge_kind="blink",
            liveness=live_ok,
            timings=timings,
        )
        dry_resp = client.post(
            "/api/v1/attendance/verify",
            data={
                "challenge_id": ch["challenge_id"],
                "dry_run": "true",
                "scenario": "REAL",
                "variant": "REPEAT_1",
                "lighting": "BRIGHT",
                "distance_cm": "50",
                "subject_employee_id": str(emp_id),
            },
            files={"video": ("clip.mp4", b"mock-mp4", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
        assert dry_resp.status_code == 200
        assert dry_resp.json()["status"] == "accepted"

        # 8. Real kiosk check-in & check-out (POST /attendance/verify matching VerifyResponse)
        v_in = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "real-in"},
            files={"video": ("clip.mp4", b"mock-mp4", "video/mp4")},
            headers=_device_headers(),
        )
        assert v_in.status_code == 200
        body_in = v_in.json()
        assert body_in["status"] == "accepted"
        assert body_in["reason"] is None
        assert body_in["employee"]["id"] == emp_id
        assert body_in["attendance"]["type"] == "check_in"
        assert body_in["attendance"]["at"].endswith("+07:00")
        work_date = body_in["attendance"]["work_date"]

        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.41,
            consistency_max_dist=0.14,
            attendance_type="check_out",
            challenge_kind="blink",
            liveness=live_ok,
            timings=timings,
        )
        v_out = client.post(
            "/api/v1/attendance/verify",
            data={"challenge_id": "real-out"},
            files={"video": ("clip.mp4", b"mock-mp4", "video/mp4")},
            headers=_device_headers(),
        )
        assert v_out.status_code == 200
        assert v_out.json()["attendance"]["type"] == "check_out"

    # 9. Retrieve today's attendance (GET /attendance/today matching TodayAttendance[])
    today_resp = client.get("/api/v1/attendance/today", headers=_device_headers())
    assert today_resp.status_code == 200
    today_rows = today_resp.json()
    assert isinstance(today_rows, list) and len(today_rows) == 1
    assert today_rows[0]["employee_id"] == emp_id
    assert today_rows[0]["work_date"] == work_date
    assert today_rows[0]["check_in_at"].endswith("+07:00")
    assert today_rows[0]["check_out_at"].endswith("+07:00")

    # 10. Retrieve monthly & daily reports (GET /reports/monthly, /reports/attendance)
    month_str = work_date[:7]
    m_resp = client.get(f"/api/v1/reports/monthly?month={month_str}", headers=auth_headers)
    assert m_resp.status_code == 200
    monthly = m_resp.json()
    assert len(monthly) == 1
    assert monthly[0]["employee_id"] == emp_id
    assert monthly[0]["days_present"] == 1
    assert monthly[0]["days_with_checkout"] == 1

    d_resp = client.get(
        f"/api/v1/reports/attendance?employee_id={emp_id}&date_from={work_date}&date_to={work_date}",
        headers=auth_headers,
    )
    assert d_resp.status_code == 200
    assert len(d_resp.json()) == 1

    # 11. Export attendance CSV (GET /reports/export.csv)
    r_csv = client.get(f"/api/v1/reports/export.csv?month={month_str}", headers=auth_headers)
    assert r_csv.status_code == 200
    assert len(list(csv.DictReader(io.StringIO(r_csv.text)))) == 1

    # 12. Retrieve evaluation trials (GET /evaluation/trials)
    t_resp = client.get("/api/v1/evaluation/trials", headers=auth_headers)
    assert t_resp.status_code == 200
    trials = t_resp.json()
    assert len(trials) == 1
    assert trials[0]["scenario"] == "REAL"

    # 13. Retrieve evaluation summary (GET /evaluation/summary matching SummaryTable)
    s_resp = client.get("/api/v1/evaluation/summary", headers=auth_headers)
    assert s_resp.status_code == 200
    summary = s_resp.json()
    assert summary["target_per_scenario"] == 56
    for scen_key in ("REAL", "PRINT", "SCREEN"):
        scen = summary["scenarios"][scen_key]
        assert isinstance(scen["far_percent"], (int, float))
        assert isinstance(scen["frr_percent"], (int, float))
        assert isinstance(scen["attack_rejection_rate_percent"], (int, float))
    assert summary["scenarios"]["REAL"]["total"] == 1

    # 14. Export evaluation CSV (GET /evaluation/export.csv)
    e_csv = client.get("/api/v1/evaluation/export.csv", headers=auth_headers)
    assert e_csv.status_code == 200
    assert len(list(csv.DictReader(io.StringIO(e_csv.text)))) == 1

    # Error shape contract: {detail: string, code: string}
    err_422 = client.post("/api/v1/employees", json={}, headers=auth_headers)
    assert err_422.status_code == 422
    assert isinstance(err_422.json()["detail"], str)
    assert err_422.json()["code"] == "VALIDATION_ERROR"

