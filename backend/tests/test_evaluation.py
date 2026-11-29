"""Unit, API, metric, matrix, CSV, and OpenAPI contract tests for Phase 3C evaluation."""
from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from unittest.mock import patch

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.models import AttendanceRecord, Employee, FaceEmbedding, VerificationAttempt
from app.services.evaluation_service import (
    DISTANCES,
    LIGHTINGS,
    SCENARIO_VARIANTS,
    SCENARIOS,
    compute_eer,
)
from app.services.liveness import LivenessMetrics, LivenessResult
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


def _seed_employee_with_face(code: str = "K001", name: str = "Andi") -> int:
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code=code, full_name=name, is_active=True)
        db.add(emp)
        db.commit()
        db.refresh(emp)
        vec = np.ones(512, dtype=np.float32)
        vec /= np.linalg.norm(vec)
        db.add(FaceEmbedding(employee_id=emp.id, embedding=vec.tobytes(), pose="front"))
        db.commit()
        return emp.id
    finally:
        db.close()


def _insert_trial(
    *,
    scenario: str = "REAL",
    variant: str = "REPEAT_1",
    lighting: str = "BRIGHT",
    distance_cm: int = 50,
    subject_employee_id: int | None = 1,
    matched_employee_id: int | None = 1,
    accepted: bool = True,
    reason: str | None = None,
    liveness_passed: bool | None = True,
    liveness_reason: str | None = None,
    match_distance: float | None = 0.4,
    is_valid_trial: bool = True,
    note: str | None = None,
    created_at: datetime | None = None,
    metrics: dict | None = None,
) -> int:
    db = TestSessionLocal()
    try:
        attempt = VerificationAttempt(
            created_at=created_at or datetime.now(tz=timezone.utc),
            attendance_type="check_in",
            challenge_kind="blink",
            liveness_passed=liveness_passed,
            liveness_reason=liveness_reason,
            matched_employee_id=matched_employee_id,
            match_distance=match_distance,
            accepted=accepted,
            reason=reason,
            processing_ms=850,
            metrics_json=json.dumps(metrics) if metrics is not None else None,
            is_trial=True,
            scenario=scenario,
            variant=variant,
            lighting=lighting,
            distance_cm=distance_cm,
            subject_employee_id=subject_employee_id,
            note=note,
            is_valid_trial=is_valid_trial,
        )
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
        return attempt.id
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Trial Recording + Metadata Validation + Dry-Run Isolation (Tests 1, 5, 16, 19)
# ---------------------------------------------------------------------------


def test_trial_recording_full_metrics_and_no_attendance_mutation(
    client: TestClient, auth_headers: dict
):
    emp_id = _seed_employee_with_face("K001", "Rina Sari")
    liveness = LivenessResult(
        passed=True,
        challenge_kind="turn",
        events=[{"direction": "left", "t": 1.1}, {"direction": "right", "t": 2.4}],
        reason=None,
        metrics=LivenessMetrics(
            fps=30.0,
            frames_total=150,
            frames_with_face=148,
            ear_min=0.19,
            ear_max=0.33,
            yaw_min=-29.4,
            yaw_max=31.2,
            blink_count=1,
        ),
    )
    timings = PipelineTimings(
        decode_ms=95,
        yolo_ms=1100,
        landmarks_ms=980,
        liveness_ms=4,
        facenet_ms=180,
        match_ms=3,
        total_ms=2362,
        effective_fps=29.5,
    )

    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        mock_verify.return_value = VerificationResult(
            accepted=True,
            reason=None,
            employee_id=emp_id,
            match_distance=0.412,
            consistency_max_dist=0.14,
            attendance_type="check_in",
            challenge_kind="turn",
            liveness=liveness,
            timings=timings,
        )
        resp = client.post(
            "/api/v1/attendance/verify",
            data={
                "challenge_id": "ch-eval-1",
                "dry_run": "true",
                "scenario": "REAL",
                "variant": "REPEAT_1",
                "lighting": "BRIGHT",
                "distance_cm": "50",
                "subject_employee_id": str(emp_id),
                "note": "ujicoba terang",
            },
            files={"video": ("clip.mp4", b"fake-mp4-bytes", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
    assert resp.status_code == 200
    assert resp.json()["status"] == "accepted"

    # Dry-run MUST NOT mutate attendance_records
    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 0
    finally:
        db.close()

    # Check stored trial via GET /evaluation/trials
    trials_resp = client.get("/api/v1/evaluation/trials", headers=auth_headers)
    assert trials_resp.status_code == 200
    trials = trials_resp.json()
    assert len(trials) == 1
    t = trials[0]
    assert t["scenario"] == "REAL"
    assert t["variant"] == "REPEAT_1"
    assert t["lighting"] == "BRIGHT"
    assert t["distance_cm"] == 50
    assert t["subject_employee_id"] == emp_id
    assert t["matched_employee_id"] == emp_id
    assert t["status"] == "accepted"
    assert t["is_valid_trial"] is True
    assert t["match_distance"] == pytest.approx(0.412)
    assert t["metrics"]["yolo_ms"] == 1100
    assert t["metrics"]["landmarks_ms"] == 980
    assert t["metrics"]["facenet_ms"] == 180
    assert t["metrics"]["effective_fps"] == pytest.approx(29.5)
    assert t["metrics"]["liveness"]["frames_total"] == 150
    assert t["metrics"]["liveness"]["frames_with_face"] == 148
    assert t["metrics"]["liveness"]["ear_min"] == pytest.approx(0.19)
    assert t["metrics"]["liveness"]["yaw_max"] == pytest.approx(31.2)


def test_unexecuted_stage_metrics_are_null_not_invented(
    client: TestClient, auth_headers: dict
):
    emp_id = _seed_employee_with_face("K002", "Tono")
    with patch.object(VerificationPipeline, "verify_bytes") as mock_verify:
        # Liveness failed -> FaceNet and matcher never executed!
        mock_verify.return_value = VerificationResult(
            accepted=False,
            reason="LIVENESS_FAILED",
            employee_id=None,
            match_distance=None,
            attendance_type="check_in",
            challenge_kind="blink",
            liveness=LivenessResult(
                passed=False,
                challenge_kind="blink",
                reason="NO_BLINK",
                metrics=LivenessMetrics(fps=30.0, frames_total=120, frames_with_face=118),
            ),
            timings=PipelineTimings(
                decode_ms=80, yolo_ms=800, landmarks_ms=700, liveness_ms=3, total_ms=1583, effective_fps=28.0
            ),
        )
        r = client.post(
            "/api/v1/attendance/verify",
            data={
                "challenge_id": "ch-live-fail",
                "dry_run": "true",
                "scenario": "PRINT",
                "variant": "4R",
                "lighting": "DIM",
                "distance_cm": "100",
                "subject_employee_id": str(emp_id),
            },
            files={"video": ("clip.mp4", b"fake-mp4", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
    assert r.status_code == 200
    trials = client.get("/api/v1/evaluation/trials", headers=auth_headers).json()
    assert len(trials) == 1
    m = trials[0]["metrics"]
    assert m["decode_ms"] == 80
    assert m["yolo_ms"] == 800
    assert m["facenet_ms"] is None
    assert m["match_ms"] is None
    assert m["match_distance"] is None
    assert m["liveness"]["ear_min"] is None
    assert m["liveness"]["yaw_min"] is None


def test_invalid_experiment_metadata_rejected_422(client: TestClient, auth_headers: dict):
    emp_id = _seed_employee_with_face("K003", "Sari")

    bad_payloads = [
        # Mismatched variant for scenario REAL (4R belongs to PRINT)
        {"challenge_id": "c", "dry_run": "true", "scenario": "REAL", "variant": "4R"},
        # Mismatched variant for scenario PRINT (VIDEO belongs to SCREEN)
        {"challenge_id": "c", "dry_run": "true", "scenario": "PRINT", "variant": "VIDEO"},
        # Variant without scenario
        {"challenge_id": "c", "dry_run": "true", "variant": "REPEAT_1"},
        # Invalid lighting
        {"challenge_id": "c", "dry_run": "true", "scenario": "REAL", "lighting": "DARK"},
        # Invalid distance
        {"challenge_id": "c", "dry_run": "true", "scenario": "REAL", "distance_cm": "75"},
        # Non-existent subject_employee_id
        {
            "challenge_id": "c",
            "dry_run": "true",
            "scenario": "REAL",
            "subject_employee_id": str(emp_id + 999),
        },
    ]
    for data in bad_payloads:
        resp = client.post(
            "/api/v1/attendance/verify",
            data=data,
            files={"video": ("clip.mp4", b"fake", "video/mp4")},
            headers=_device_headers(auth_headers),
        )
        assert resp.status_code == 422, f"Expected 422 for {data}, got {resp.status_code}"
        assert resp.json()["code"] == "VALIDATION_ERROR"


# ---------------------------------------------------------------------------
# Summary, Zero Denominator, FAR / FRR / ARR, Invalid Trial Exclusion (Tests 2, 3, 4, 6, 7, 8, 9, 17, 19)
# ---------------------------------------------------------------------------


def test_zero_attempt_summary_has_no_nulls(client: TestClient, auth_headers: dict):
    resp = client.get("/api/v1/evaluation/summary", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["target_per_scenario"] == 56
    assert list(body["scenarios"].keys()) == ["REAL", "PRINT", "SCREEN"]
    for scen in SCENARIOS:
        s = body["scenarios"][scen]
        assert s["total"] == 0
        assert s["accepted"] == 0
        assert s["rejected"] == 0
        assert s["far_percent"] == 0.0
        assert s["frr_percent"] == 0.0
        assert s["attack_rejection_rate_percent"] == 0.0
        assert s["accuracy_percent"] == 0.0
    assert set(body["breakdown"]["overall"]["zero_denominator_scenarios"]) == {
        "REAL",
        "PRINT",
        "SCREEN",
    }
    assert body["breakdown"]["experiment_matrix"]["complete"] is False
    assert body["breakdown"]["eer"]["available"] is False


def test_far_frr_arr_misidentification_and_invalid_exclusion(
    client: TestClient, auth_headers: dict
):
    # REAL: 4 valid (2 true accept, 1 LIVENESS_FAILED reject, 1 misidentified as other employee) + 1 invalid technical fail
    _insert_trial(scenario="REAL", variant="REPEAT_1", subject_employee_id=1, matched_employee_id=1, accepted=True, match_distance=0.30)
    _insert_trial(scenario="REAL", variant="REPEAT_2", subject_employee_id=1, matched_employee_id=1, accepted=True, match_distance=0.35)
    _insert_trial(scenario="REAL", variant="REPEAT_1", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="LIVENESS_FAILED", liveness_passed=False, match_distance=None)
    # Matched wrong employee (2 instead of 1) -> counts as rejected + misidentified in FRR!
    _insert_trial(scenario="REAL", variant="REPEAT_2", subject_employee_id=1, matched_employee_id=2, accepted=True, match_distance=0.65)
    # Invalid trial -> MUST be excluded from valid total/FRR denominator
    _insert_trial(scenario="REAL", variant="REPEAT_1", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="VIDEO_INVALID", is_valid_trial=False, match_distance=None)

    # PRINT: 4 valid (1 false accept spoof, 3 rejected) + 1 invalid CHALLENGE_EXPIRED
    _insert_trial(scenario="PRINT", variant="4R", subject_employee_id=1, matched_employee_id=1, accepted=True, match_distance=0.72)
    _insert_trial(scenario="PRINT", variant="4R", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="LIVENESS_FAILED", liveness_passed=False, match_distance=None)
    _insert_trial(scenario="PRINT", variant="A4", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="LIVENESS_FAILED", liveness_passed=False, match_distance=None)
    _insert_trial(scenario="PRINT", variant="A4", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="FACE_NOT_REGISTERED", liveness_passed=True, match_distance=1.25)
    _insert_trial(scenario="PRINT", variant="4R", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="CHALLENGE_EXPIRED", is_valid_trial=False, match_distance=None)

    # SCREEN: 2 valid (all rejected)
    _insert_trial(scenario="SCREEN", variant="PHOTO", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="LIVENESS_FAILED", liveness_passed=False, match_distance=None)
    _insert_trial(scenario="SCREEN", variant="VIDEO", subject_employee_id=1, matched_employee_id=None, accepted=False, reason="LIVENESS_FAILED", liveness_passed=False, match_distance=None)

    resp = client.get("/api/v1/evaluation/summary", headers=auth_headers)
    assert resp.status_code == 200
    s = resp.json()["scenarios"]

    # REAL: 4 valid -> 2 accepted, 2 rejected (1 liveness + 1 misidentified) -> FRR = 50.0%
    assert s["REAL"]["total"] == 4
    assert s["REAL"]["accepted"] == 2
    assert s["REAL"]["rejected"] == 2
    assert s["REAL"]["frr_percent"] == pytest.approx(50.0)
    assert s["REAL"]["far_percent"] == 0.0
    assert s["REAL"]["liveness_rejected"] == 1
    assert s["REAL"]["misidentified"] == 1
    assert s["REAL"]["technical_excluded"] == 1
    assert s["REAL"]["accuracy_percent"] == pytest.approx(50.0)

    # PRINT: 4 valid -> 1 accepted, 3 rejected -> FAR = 25.0%, ARR = 75.0%
    assert s["PRINT"]["total"] == 4
    assert s["PRINT"]["accepted"] == 1
    assert s["PRINT"]["rejected"] == 3
    assert s["PRINT"]["far_percent"] == pytest.approx(25.0)
    assert s["PRINT"]["attack_rejection_rate_percent"] == pytest.approx(75.0)
    assert s["PRINT"]["far_percent"] + s["PRINT"]["attack_rejection_rate_percent"] == pytest.approx(100.0)
    assert s["PRINT"]["liveness_rejected"] == 2
    assert s["PRINT"]["identity_rejected"] == 1
    assert s["PRINT"]["technical_excluded"] == 1

    # SCREEN: 2 valid -> 0 accepted, 2 rejected -> FAR = 0.0%, ARR = 100.0%
    assert s["SCREEN"]["total"] == 2
    assert s["SCREEN"]["far_percent"] == 0.0
    assert s["SCREEN"]["attack_rejection_rate_percent"] == pytest.approx(100.0)


# ---------------------------------------------------------------------------
# EER Calculation & Unavailability (Tests 10, 11)
# ---------------------------------------------------------------------------


def test_eer_calculation_and_unavailable_cases(client: TestClient, auth_headers: dict):
    # Unit test: clean separation -> 0.0% EER
    sep = compute_eer([0.2, 0.3], [0.7, 0.8])
    assert sep["available"] is True
    assert sep["eer_percent"] == 0.0
    assert sep["threshold"] == pytest.approx(0.5)

    # Unit test: overlapping genuine [0.2, 0.4, 0.6] vs impostor [0.3, 0.5, 0.7]
    # At threshold 0.45: FRR=1/3, FAR=1/3 -> EER=33.33%
    ov = compute_eer([0.2, 0.4, 0.6], [0.3, 0.5, 0.7])
    assert ov["available"] is True
    assert ov["eer_percent"] == pytest.approx(33.33)
    assert ov["threshold"] == pytest.approx(0.45)

    # Summary with ONLY liveness-blocked spoofs (no impostor match_distance) -> EER unavailable!
    _insert_trial(scenario="REAL", match_distance=0.3, accepted=True)
    _insert_trial(
        scenario="PRINT",
        variant="4R",
        accepted=False,
        reason="LIVENESS_FAILED",
        liveness_passed=False,
        match_distance=None,
    )
    res_no_imp = client.get("/api/v1/evaluation/summary", headers=auth_headers).json()
    assert res_no_imp["breakdown"]["eer"]["available"] is False
    assert res_no_imp["breakdown"]["eer"]["eer_percent"] is None
    assert "impostor" in res_no_imp["breakdown"]["eer"]["reason"]

    # Add impostor trial WITH FaceNet match_distance -> EER becomes available!
    _insert_trial(
        scenario="PRINT",
        variant="A4",
        accepted=False,
        reason="FACE_NOT_REGISTERED",
        liveness_passed=True,
        match_distance=0.9,
    )
    res_with_imp = client.get("/api/v1/evaluation/summary", headers=auth_headers).json()
    assert res_with_imp["breakdown"]["eer"]["available"] is True
    assert res_with_imp["breakdown"]["eer"]["eer_percent"] == 0.0


# ---------------------------------------------------------------------------
# Filtering, Pagination, Deletion, Auth, CSV Export (Tests 12, 13, 14, 15)
# ---------------------------------------------------------------------------


def test_trials_filter_pagination_delete_and_auth(client: TestClient, auth_headers: dict):
    emp_id = _seed_employee_with_face("K010", "Dewi")
    # Seed attendance & embedding to prove delete_trial doesn't touch them
    db = TestSessionLocal()
    try:
        db.add(
            AttendanceRecord(
                employee_id=emp_id,
                work_date="2026-11-27",
                check_in_at=datetime(2026, 11, 27, 1, 0, tzinfo=timezone.utc),
            )
        )
        db.commit()
    finally:
        db.close()

    t1 = _insert_trial(
        scenario="REAL",
        variant="REPEAT_1",
        lighting="BRIGHT",
        subject_employee_id=emp_id,
        created_at=datetime(2026, 11, 26, 2, 0, tzinfo=timezone.utc),  # 2026-11-26 WIB
    )
    t2 = _insert_trial(
        scenario="PRINT",
        variant="4R",
        lighting="DIM",
        subject_employee_id=emp_id,
        created_at=datetime(2026, 11, 27, 2, 0, tzinfo=timezone.utc),  # 2026-11-27 WIB
    )
    t3 = _insert_trial(
        scenario="SCREEN",
        variant="VIDEO",
        lighting="DIM",
        subject_employee_id=999,
        is_valid_trial=False,
        reason="VIDEO_INVALID",
        accepted=False,
        match_distance=None,
        created_at=datetime(2026, 11, 27, 3, 0, tzinfo=timezone.utc),
    )

    # Admin auth required on all evaluation endpoints
    for method, url in (
        ("GET", "/api/v1/evaluation/trials"),
        ("DELETE", f"/api/v1/evaluation/trials/{t1}"),
        ("GET", "/api/v1/evaluation/summary"),
        ("GET", "/api/v1/evaluation/export.csv"),
    ):
        unauth = client.request(method, url)
        assert unauth.status_code == 401

    # Filter scenario + lighting + date + exclude invalid + pagination
    r_print = client.get("/api/v1/evaluation/trials?scenario=PRINT", headers=auth_headers)
    assert [x["id"] for x in r_print.json()] == [t2]

    r_dim_valid = client.get(
        "/api/v1/evaluation/trials?lighting=DIM&include_invalid=false",
        headers=auth_headers,
    )
    assert [x["id"] for x in r_dim_valid.json()] == [t2]

    r_date = client.get(
        "/api/v1/evaluation/trials?date_from=2026-11-27&date_to=2026-11-27",
        headers=auth_headers,
    )
    assert [x["id"] for x in r_date.json()] == [t3, t2]

    r_page = client.get(
        "/api/v1/evaluation/trials?limit=1&offset=1", headers=auth_headers
    )
    assert [x["id"] for x in r_page.json()] == [t2]

    # Delete t1; attendance and face embeddings MUST survive
    r_del = client.delete(f"/api/v1/evaluation/trials/{t1}", headers=auth_headers)
    assert r_del.status_code == 200
    assert client.delete(f"/api/v1/evaluation/trials/{t1}", headers=auth_headers).status_code == 404

    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).filter_by(employee_id=emp_id).count() == 1
        assert db.query(FaceEmbedding).filter_by(employee_id=emp_id).count() == 1
    finally:
        db.close()


def test_csv_export_accuracy_and_formula_safety(client: TestClient, auth_headers: dict):
    _insert_trial(
        scenario="PRINT",
        variant="4R",
        lighting="DIM",
        distance_cm=100,
        accepted=False,
        reason="LIVENESS_FAILED",
        liveness_passed=False,
        match_distance=None,
        note="=SUM(A1:A2)",
        metrics={
            "decode_ms": 50,
            "yolo_ms": 600,
            "landmarks_ms": 400,
            "liveness_ms": 5,
            "facenet_ms": None,
            "match_ms": None,
            "effective_fps": 28.4,
            "liveness": {"frames_total": 140, "frames_with_face": 135, "yaw_min": -14.5},
        },
    )
    resp = client.get("/api/v1/evaluation/export.csv", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    assert "evaluasi.csv" in resp.headers.get("content-disposition", "")

    reader = csv.DictReader(io.StringIO(resp.text))
    rows = list(reader)
    assert len(rows) == 1
    row = rows[0]
    assert row["scenario"] == "PRINT"
    assert row["status"] == "rejected"
    assert row["facenet_ms"] == ""
    assert row["match_distance"] == ""
    assert row["frames_total"] == "140"
    assert row["yaw_min"] == "-14.5"
    # Formula injection prefix escaped with leading single quote
    assert row["note"] == "'=SUM(A1:A2)"


# ---------------------------------------------------------------------------
# 168-Trial Matrix Completeness & OpenAPI Contract Sync (Tests 18, 20)
# ---------------------------------------------------------------------------


def test_168_trial_matrix_completeness_detection(client: TestClient, auth_headers: dict):
    db = TestSessionLocal()
    try:
        rows = []
        for emp_idx in range(1, 8):
            for scen in SCENARIOS:
                for var in SCENARIO_VARIANTS[scen]:
                    for light in LIGHTINGS:
                        for dist in DISTANCES:
                            rows.append(
                                VerificationAttempt(
                                    is_trial=True,
                                    is_valid_trial=True,
                                    scenario=scen,
                                    variant=var,
                                    lighting=light,
                                    distance_cm=dist,
                                    subject_employee_id=emp_idx,
                                    matched_employee_id=emp_idx if scen == "REAL" else None,
                                    accepted=(scen == "REAL"),
                                    reason=None if scen == "REAL" else "LIVENESS_FAILED",
                                    liveness_passed=(scen == "REAL"),
                                    challenge_kind="blink",
                                    processing_ms=900,
                                )
                            )
        # Seed 167 first (missing last trial) to verify incomplete detection
        db.add_all(rows[:-1])
        db.commit()
    finally:
        db.close()

    partial = client.get("/api/v1/evaluation/summary", headers=auth_headers).json()
    assert partial["breakdown"]["experiment_matrix"]["actual_valid_total"] == 167
    assert partial["breakdown"]["experiment_matrix"]["complete"] is False
    assert partial["breakdown"]["experiment_matrix"]["incomplete_cells_count"] == 1
    assert partial["breakdown"]["experiment_matrix"]["incomplete_scenarios"] == ["SCREEN"]

    # Insert 168th trial -> matrix completes cleanly
    db = TestSessionLocal()
    try:
        db.add(rows[-1])
        db.commit()
    finally:
        db.close()

    full = client.get("/api/v1/evaluation/summary", headers=auth_headers).json()
    assert full["scenarios"]["REAL"]["total"] == 56
    assert full["scenarios"]["PRINT"]["total"] == 56
    assert full["scenarios"]["SCREEN"]["total"] == 56
    assert full["breakdown"]["experiment_matrix"]["actual_valid_total"] == 168
    assert full["breakdown"]["experiment_matrix"]["complete"] is True
    assert full["breakdown"]["experiment_matrix"]["incomplete_cells_count"] == 0


def test_openapi_contains_evaluation_routes_and_attendance_still_works(
    client: TestClient, auth_headers: dict
):
    openapi = client.get("/openapi.json").json()
    paths = openapi["paths"]
    assert "/api/v1/evaluation/trials" in paths
    assert "/api/v1/evaluation/trials/{trial_id}" in paths
    assert "/api/v1/evaluation/summary" in paths
    assert "/api/v1/evaluation/export.csv" in paths
    assert "/api/v1/attendance/challenge" in paths
    assert "/api/v1/attendance/verify" in paths
    assert "/api/v1/attendance/today" in paths

    # Attendance challenge smoke check
    ch = client.post(
        "/api/v1/attendance/challenge",
        json={"type": "check_in"},
        headers=_device_headers(),
    )
    assert ch.status_code == 200

