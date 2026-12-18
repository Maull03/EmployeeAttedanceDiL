"""Unit and API tests for Phase FA-2 false-acceptance diagnostics and isolation."""
from __future__ import annotations

import json
import logging
import math
from pathlib import Path
from unittest.mock import MagicMock, patch

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.models import AttendanceRecord, Employee, FaceEmbedding, VerificationAttempt
from app.services.detector import FaceBox
from app.services.embedding_cache import EmbeddingCache
from app.services.matcher import (
    PREPROCESSING_VERSION,
    check_embedding_consistency,
    match_embeddings,
    score_flat_nearest,
    score_front_only,
    score_normalized_centroid,
    score_top2_pose_mean,
)
from app.services.verification import _FrameObservation, _select_frontal_frames
from scripts.prepare_repro_db import prepare_repro_database
from scripts.run_repro_scan import run_repro_scan
from tests.conftest import TestSessionLocal


def _unit_vec(weights: dict[int, float], dim: int = 512) -> np.ndarray:
    """Create a deterministic L2-normalized 512-d vector from sparse basis weights."""
    vec = np.zeros(dim, dtype=np.float32)
    for idx, val in weights.items():
        vec[idx] = val
    norm = float(np.linalg.norm(vec))
    assert norm > 0.0
    return (vec / norm).astype(np.float32)


def _device_headers(extra: dict | None = None) -> dict:
    headers = {"X-Device-Key": settings.DEVICE_API_KEY}
    if extra:
        headers.update(extra)
    return headers


def _seed_employee_with_poses(
    code: str,
    full_name: str,
    poses: dict[str, np.ndarray],
    *,
    active: bool = True,
) -> int:
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code=code, full_name=full_name, is_active=active)
        db.add(emp)
        db.flush()
        for pose_name, vec in poses.items():
            db.add(
                FaceEmbedding(
                    employee_id=emp.id,
                    pose=pose_name,
                    embedding=vec.astype(np.float32).tobytes(),
                )
            )
        db.commit()
        db.refresh(emp)
        return emp.id
    finally:
        db.close()


def _make_valid_mp4_bytes(tmp_path: Path, num_frames: int = 30, fps: float = 20.0) -> bytes:
    path = tmp_path / "repro_clip.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (160, 120))
    assert writer.isOpened()
    try:
        for i in range(num_frames):
            frame = np.full((120, 160, 3), (i * 11) % 255, dtype=np.uint8)
            writer.write(frame)
    finally:
        writer.release()
    return path.read_bytes()


def _create_challenge(
    client: TestClient,
    *,
    force_kind: str = "blink",
    headers: dict | None = None,
) -> str:
    resp = client.post(
        "/api/v1/attendance/challenge",
        headers=_device_headers(headers),
        json={"type": "check_in", "force_kind": force_kind},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["challenge_id"]


# ---------------------------------------------------------------------------
# Unit tests: EmbeddingCache.find_top_k
# ---------------------------------------------------------------------------


def test_find_top_k_empty_cache_returns_empty():
    cache = EmbeddingCache()
    query = _unit_vec({0: 1.0})
    assert cache.find_top_k(query, k=2) == []


def test_find_top_k_distinct_employees_and_ordering(client: TestClient):
    e1 = _seed_employee_with_poses(
        "EMP01",
        "Alice Pratama",
        {
            "front": _unit_vec({0: 1.0}),
            "left": _unit_vec({0: 0.99, 1: 0.14}),
        },
    )
    e2 = _seed_employee_with_poses(
        "EMP02",
        "Budi Hartono",
        {
            "front": _unit_vec({0: math.cos(0.9), 2: math.sin(0.9)}),
            "right": _unit_vec({0: math.cos(1.1), 2: math.sin(1.1)}),
        },
    )
    e3 = _seed_employee_with_poses(
        "EMP03",
        "Citra Wijaya",
        {"front": _unit_vec({3: 1.0})},
    )

    cache = EmbeddingCache()
    db = TestSessionLocal()
    try:
        cache.refresh(db)
    finally:
        db.close()

    query = _unit_vec({0: 0.995, 1: 0.1})
    top2 = cache.find_top_k(query, k=2)

    assert len(top2) == 2
    assert [eid for eid, _ in top2] == [e1, e2]
    assert top2[0][1] < top2[1][1]
    assert e3 not in [eid for eid, _ in top2]
    # Must contain scalar distances only (never embedding arrays).
    assert all(isinstance(eid, int) and isinstance(dist, float) for eid, dist in top2)


def test_find_top_k_unknown_identity_and_equal_distance_tiebreak(client: TestClient):
    e1 = _seed_employee_with_poses("EMP10", "Delta Satu", {"front": _unit_vec({10: 1.0})})
    e2 = _seed_employee_with_poses("EMP11", "Delta Dua", {"front": _unit_vec({11: 1.0})})

    cache = EmbeddingCache()
    db = TestSessionLocal()
    try:
        cache.refresh(db)
    finally:
        db.close()

    # Orthogonal to both basis vectors 10 and 11 -> equal distance sqrt(2) ~= 1.4142 > threshold 1.0
    unknown_query = _unit_vec({12: 1.0})
    emp_match, best_dist = cache.find_best_match(unknown_query, threshold=1.0)
    assert emp_match is None
    assert best_dist == pytest.approx(math.sqrt(2), abs=1e-3)

    top2 = cache.find_top_k(unknown_query, k=2)
    assert [eid for eid, _ in top2] == [min(e1, e2), max(e1, e2)]
    assert top2[0][1] == pytest.approx(math.sqrt(2), abs=1e-4)
    assert top2[1][1] == pytest.approx(math.sqrt(2), abs=1e-4)


# ---------------------------------------------------------------------------
# Unit tests: Matcher behavior, FA-2 strategies A-G, fallback & consistency
# ---------------------------------------------------------------------------


def test_unknown_embedding_near_old_threshold_and_diagnostics(client: TestClient):
    e1 = _seed_employee_with_poses("EMP20", "Eko Saputra", {"front": _unit_vec({0: 1.0})})
    _seed_employee_with_poses("EMP21", "Fani Kusuma", {"front": _unit_vec({1: 1.0})})

    cache = EmbeddingCache()
    db = TestSessionLocal()
    try:
        cache.refresh(db)
    finally:
        db.close()

    # Unknown probe placed at Euclidean distance 0.9800 from EMP20 (inside permissive threshold=1.0).
    theta = 2.0 * math.asin(0.98 / 2.0)
    unknown_near_threshold = _unit_vec({0: math.cos(theta), 5: math.sin(theta)})

    outcome = match_embeddings([unknown_near_threshold], cache, threshold=1.0)
    assert outcome.matched is True
    assert outcome.employee_id == e1
    assert outcome.distance == pytest.approx(0.98, abs=1e-3)
    assert outcome.diagnostics is not None
    assert outcome.diagnostics.embedding_dim == 512
    assert outcome.diagnostics.embedding_norm == pytest.approx(1.0, abs=1e-4)
    assert outcome.diagnostics.top1_dist == pytest.approx(0.98, abs=1e-3)
    assert outcome.diagnostics.top2_dist == pytest.approx(math.sqrt(2), abs=1e-3)
    assert len(outcome.diagnostics.top_candidates) == 2


def test_multipose_false_nearest_neighbor_and_strategy_comparison():
    templates = {
        1: [
            ("front", _unit_vec({0: 1.0})),
            ("right", _unit_vec({0: math.cos(0.3), 1: -math.sin(0.3)})),
            ("up", _unit_vec({0: math.cos(0.3), 2: math.sin(0.3)})),
            ("down", _unit_vec({0: math.cos(0.3), 2: -math.sin(0.3)})),
            # Noisy/extreme off-angle pose pulls identity neighborhood toward axis 1.
            ("left", _unit_vec({0: math.cos(0.55), 1: math.sin(0.55)})),
        ],
        2: [
            ("front", _unit_vec({3: 1.0})),
        ],
    }

    # Unknown impostor aligned further along axis 1: < 1.0 from extreme 'left' pose, > 1.0 from front & centroid.
    angle = 1.50
    impostor_query = _unit_vec({0: math.cos(angle), 1: math.sin(angle)})

    flat_id, flat_dist = score_flat_nearest(templates, impostor_query, threshold=1.0)
    front_id, front_dist = score_front_only(templates, impostor_query, threshold=1.0)
    cent_id, cent_dist = score_normalized_centroid(templates, impostor_query, threshold=1.0)
    top2_id, top2_dist = score_top2_pose_mean(templates, impostor_query, threshold=1.0)

    assert flat_id == 1 and flat_dist is not None and flat_dist < 1.0
    assert front_id is None and front_dist is not None and front_dist > 1.0
    assert cent_id is None and cent_dist is not None and cent_dist > 1.0
    assert top2_id is None and top2_dist is not None and top2_dist > 1.0


def test_non_frontal_fallback_when_all_frames_off_angle():
    dummy_rgb = np.zeros((16, 16, 3), dtype=np.uint8)
    box = FaceBox(x1=0, y1=0, x2=10, y2=10, conf=0.9)
    obs = [
        _FrameObservation(index=0, timestamp_s=0.0, rgb=dummy_rgb, box=box, yaw_deg=26.5),
        _FrameObservation(index=3, timestamp_s=0.2, rgb=dummy_rgb, box=box, yaw_deg=-18.0),
        _FrameObservation(index=6, timestamp_s=0.4, rgb=dummy_rgb, box=box, yaw_deg=15.0),
    ]
    selected = _select_frontal_frames(obs, frontal_yaw_max_deg=10.0, max_frames=3)
    assert len(selected) == 3
    assert [round(abs(o.yaw_deg), 1) for o in selected] == [15.0, 18.0, 26.5]


def test_single_frame_consistency_and_shared_threshold_coupling():
    e1 = _unit_vec({0: 1.0})
    single_ok, single_dist = check_embedding_consistency([e1], max_pairwise_dist=1.0)
    assert single_ok is True
    assert single_dist == 0.0

    # Two frames separated by 0.90 pass when threshold=1.0, proving threshold coupling.
    theta_090 = 2.0 * math.asin(0.90 / 2.0)
    e2 = _unit_vec({0: math.cos(theta_090), 4: math.sin(theta_090)})
    coupled_ok, coupled_dist = check_embedding_consistency([e1, e2], max_pairwise_dist=1.0)
    assert coupled_ok is True
    assert coupled_dist == pytest.approx(0.90, abs=1e-3)


# ---------------------------------------------------------------------------
# API tests: telemetry, auth, isolation, zero PII, dry-run & repro filtering
# ---------------------------------------------------------------------------


def _run_verify_with_mocked_vision(
    client: TestClient,
    tmp_path: Path,
    *,
    probe_vec: np.ndarray,
    yaws: list[float],
    extra_form: dict[str, str],
    headers: dict[str, str] | None = None,
    challenge_headers: dict[str, str] | None = None,
    challenge_kind: str = "blink",
):
    challenge_id = _create_challenge(
        client,
        force_kind=challenge_kind,
        headers=challenge_headers if challenge_headers is not None else headers,
    )
    video_bytes = _make_valid_mp4_bytes(tmp_path, num_frames=30, fps=20.0)

    client.app.state.detector.detect.return_value = [
        FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96)
    ]
    client.app.state.landmark_extractor = MagicMock()
    client.app.state.landmark_extractor.extract.return_value = MagicMock(
        points_px=np.zeros((468, 2), dtype=np.float32),
        width=160,
        height=120,
    )
    client.app.state.recognizer.embed_face.return_value = probe_vec

    # Blink sequence: open -> closed (3 frames) -> open so blink liveness passes.
    ears = iter([0.30, 0.30, 0.12, 0.12, 0.12, 0.30] + [0.30] * 60)
    yaw_iter = iter(yaws + [yaws[-1]] * 60)

    with (
        patch(
            "app.services.verification.landmarks_consistent_with_boxes",
            return_value=FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96),
        ),
        patch("app.services.verification.compute_ear", side_effect=lambda _pts: next(ears)),
        patch(
            "app.services.verification.estimate_yaw_deg",
            side_effect=lambda _pts, _w, _h, yaw_sign=1: next(yaw_iter),
        ),
    ):
        req_headers = _device_headers(headers)
        form = {"challenge_id": challenge_id, **extra_form}
        return client.post(
            "/api/v1/attendance/verify",
            headers=req_headers,
            data=form,
            files={"video": ("scan.mp4", video_bytes, "video/mp4")},
        )


def test_api_repro_telemetry_missing_frontal_and_no_raw_biometrics(
    client: TestClient, auth_headers: dict, tmp_path: Path, caplog
):
    secret_name = "RinaRahasia"
    e1 = _seed_employee_with_poses("EMP30", secret_name, {"front": _unit_vec({0: 1.0})})
    _seed_employee_with_poses("EMP31", "SariKedua", {"front": _unit_vec({1: 1.0})})
    db = TestSessionLocal()
    try:
        client.app.state.embedding_cache.refresh(db)
    finally:
        db.close()

    # Orthogonal probe -> UNKNOWN rejected, all frames non-frontal (yaw=22.0) -> fallback flagged.
    unknown_vec = _unit_vec({7: 1.0})
    caplog.set_level(logging.INFO)
    resp = _run_verify_with_mocked_vision(
        client,
        tmp_path,
        probe_vec=unknown_vec,
        yaws=[22.0] * 12,
        extra_form={
            "dry_run": "true",
            "diagnostic_mode": "true",
            "ground_truth": "UNKNOWN",
            "subject_alias": "unk_01",
        },
        headers=auth_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == {"status", "reason", "message", "employee", "attendance", "debug"}
    assert body["status"] == "rejected"
    assert body["reason"] == "FACE_NOT_REGISTERED"

    diag = body["debug"]["diagnostics"]
    assert diag["subject_alias"] == "unk_01"
    assert diag["ground_truth"] == "UNKNOWN"
    assert diag["liveness_outcome"] == "passed"
    assert diag["configured_threshold"] == pytest.approx(settings.FACE_MATCH_THRESHOLD)
    assert diag["embedding_dim"] == 512
    assert diag["embedding_norm"] == pytest.approx(1.0, abs=1e-4)
    assert diag["top1_distance"] == pytest.approx(math.sqrt(2), abs=1e-3)
    assert diag["top2_distance"] == pytest.approx(math.sqrt(2), abs=1e-3)
    assert diag["top1_candidate_alias"].startswith("enrolled_")
    assert diag["top2_candidate_alias"].startswith("enrolled_")
    assert diag["candidate_frames"] > 0
    assert diag["frontal_frames"] == 0
    assert diag["used_non_frontal_fallback"] is True
    assert diag["preprocessing_version"] == PREPROCESSING_VERSION
    assert diag["api_decision"] == "rejected"

    telemetry_logs = [r.message for r in caplog.records if "stage=diagnostic_telemetry" in r.message]
    assert len(telemetry_logs) == 1
    log_text = telemetry_logs[0]
    assert secret_name not in log_text
    assert f"top1_alias={e1}" not in log_text
    assert settings.JWT_SECRET not in log_text
    assert settings.DEVICE_API_KEY not in log_text


def test_api_diagnostic_mode_isolation_and_auth_guards(
    client: TestClient, auth_headers: dict, tmp_path: Path
):
    _seed_employee_with_poses("EMP40", "TonoGenuin", {"front": _unit_vec({0: 1.0})})
    db = TestSessionLocal()
    try:
        client.app.state.embedding_cache.refresh(db)
    finally:
        db.close()

    # 1. Requires admin auth (403 when missing, 401 when bad token)
    resp_unauth = _run_verify_with_mocked_vision(
        client,
        tmp_path,
        probe_vec=_unit_vec({0: 1.0}),
        yaws=[0.0] * 30,
        extra_form={"dry_run": "true", "diagnostic_mode": "true", "ground_truth": "GENUINE"},
        challenge_headers=auth_headers,
    )
    assert resp_unauth.status_code == 403

    resp_bad_tok = _run_verify_with_mocked_vision(
        client,
        tmp_path,
        probe_vec=_unit_vec({0: 1.0}),
        yaws=[0.0] * 30,
        extra_form={"dry_run": "true", "diagnostic_mode": "true", "ground_truth": "GENUINE"},
        headers={"Authorization": "Bearer invalid.jwt.token"},
        challenge_headers=auth_headers,
    )
    assert resp_bad_tok.status_code == 401

    # 2. Requires dry_run=true
    resp_no_dry = _run_verify_with_mocked_vision(
        client,
        tmp_path,
        probe_vec=_unit_vec({0: 1.0}),
        yaws=[0.0] * 12,
        extra_form={"diagnostic_mode": "true", "ground_truth": "GENUINE"},
        headers=auth_headers,
    )
    assert resp_no_dry.status_code == 422

    # 3. Outside APP_ENV=dev, telemetry is NOT attached or logged
    with patch.object(settings, "APP_ENV", "prod"):
        resp_prod = _run_verify_with_mocked_vision(
            client,
            tmp_path,
            probe_vec=_unit_vec({0: 1.0}),
            yaws=[0.0] * 12,
            extra_form={"dry_run": "true", "diagnostic_mode": "true", "ground_truth": "GENUINE"},
            headers=auth_headers,
        )
    assert resp_prod.status_code == 200
    assert "diagnostics" not in resp_prod.json()["debug"]


def test_repro_dry_run_no_attendance_and_excluded_from_official_evaluation(
    client: TestClient, auth_headers: dict, tmp_path: Path
):
    emp_id = _seed_employee_with_poses("EMP50", "UmarTes", {"front": _unit_vec({0: 1.0})})
    db = TestSessionLocal()
    try:
        client.app.state.embedding_cache.refresh(db)
    finally:
        db.close()

    # Run reproduction dry-run genuine scan + explicit note="repro_fa_phase4" legacy attempt.
    resp_repro = _run_verify_with_mocked_vision(
        client,
        tmp_path,
        probe_vec=_unit_vec({0: 1.0}),
        yaws=[0.0] * 12,
        extra_form={
            "dry_run": "true",
            "diagnostic_mode": "true",
            "ground_truth": "GENUINE",
            "subject_alias": "subj_01",
            "scenario": "REAL",
            "variant": "REPEAT_1",
            "lighting": "BRIGHT",
            "distance_cm": "50",
            "subject_employee_id": str(emp_id),
            "note": "repro_fa2",
        },
        headers=auth_headers,
    )
    assert resp_repro.status_code == 200
    assert resp_repro.json()["status"] == "accepted"

    # Also seed an attempt with is_trial=True & legacy note="repro_fa_phase4" to verify filter.
    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 0
        db.add(
            VerificationAttempt(
                attendance_type="check_in",
                challenge_kind="blink",
                liveness_passed=True,
                matched_employee_id=emp_id,
                match_distance=0.45,
                accepted=True,
                processing_ms=100,
                is_trial=True,
                scenario="REAL",
                variant="REPEAT_1",
                lighting="BRIGHT",
                distance_cm=50,
                subject_employee_id=emp_id,
                note="repro_fa_phase4",
                is_valid_trial=True,
            )
        )
        db.commit()
    finally:
        db.close()

    # Official evaluation endpoints must exclude ALL reproduction rows.
    trials_resp = client.get("/api/v1/evaluation/trials", headers=auth_headers)
    assert trials_resp.status_code == 200
    assert trials_resp.json() == []

    summary_resp = client.get("/api/v1/evaluation/summary", headers=auth_headers)
    assert summary_resp.status_code == 200
    assert summary_resp.json()["breakdown"]["overall"]["total_valid_trials"] == 0

    csv_resp = client.get("/api/v1/evaluation/export.csv", headers=auth_headers)
    assert csv_resp.status_code == 200
    lines = [line for line in csv_resp.text.strip().splitlines() if line]
    assert len(lines) == 1  # Header row only

    # Normal non-repro attendance still functions cleanly.
    resp_normal = _run_verify_with_mocked_vision(
        client,
        tmp_path,
        probe_vec=_unit_vec({0: 1.0}),
        yaws=[0.0] * 12,
        extra_form={},
        challenge_headers=auth_headers,
    )
    assert resp_normal.status_code == 200
    assert resp_normal.json()["status"] == "accepted"
    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 1
    finally:
        db.close()


def test_prepare_repro_database_isolation(tmp_path: Path):
    repro_db = tmp_path / "face_accept_repro.db"
    counts = prepare_repro_database(repro_db)
    assert repro_db.exists()
    assert counts == {
        "admins": 0,
        "employees": 0,
        "face_embeddings": 0,
        "attendance_records": 0,
        "verification_attempts": 0,
    }

    with pytest.raises(ValueError, match="app.db"):
        prepare_repro_database(tmp_path / "app.db")


def test_fa2_1_operator_harness_end_to_end(
    client: TestClient, auth_headers: dict, tmp_path: Path
):
    # Ensure auth_headers fixture created testadmin; harness itself logs in via /auth/login.
    assert auth_headers["Authorization"].startswith("Bearer ")
    e1 = _seed_employee_with_poses("REPRO01", "SubjekSatu", {"front": _unit_vec({0: 1.0})})
    _seed_employee_with_poses("REPRO02", "SubjekDua", {"front": _unit_vec({1: 1.0})})
    db = TestSessionLocal()
    try:
        client.app.state.embedding_cache.refresh(db)
    finally:
        db.close()

    clip_path = tmp_path / "sample_repro.mp4"
    clip_path.write_bytes(_make_valid_mp4_bytes(tmp_path, num_frames=30, fps=20.0))

    client.app.state.detector.detect.return_value = [
        FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96)
    ]
    client.app.state.landmark_extractor = MagicMock()
    client.app.state.landmark_extractor.extract.return_value = MagicMock(
        points_px=np.zeros((468, 2), dtype=np.float32),
        width=160,
        height=120,
    )

    def _submit(probe_vec: np.ndarray, gt: str, alias: str) -> dict:
        client.app.state.recognizer.embed_face.return_value = probe_vec
        ears = iter([0.30, 0.30, 0.12, 0.12, 0.12, 0.30] + [0.30] * 60)
        yaws = iter([0.0] * 60)
        with (
            patch(
                "app.services.verification.landmarks_consistent_with_boxes",
                return_value=FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96),
            ),
            patch("app.services.verification.compute_ear", side_effect=lambda _pts: next(ears)),
            patch(
                "app.services.verification.estimate_yaw_deg",
                side_effect=lambda _pts, _w, _h, yaw_sign=1: next(yaws),
            ),
        ):
            return run_repro_scan(
                base_url="/api/v1",
                device_key=settings.DEVICE_API_KEY,
                username="testadmin",
                password="testpass123",
                video_path=clip_path,
                ground_truth=gt,
                subject_alias=alias,
                force_kind="blink",
                subject_employee_id=e1 if gt == "GENUINE" else None,
                http_client=client,
            )

    genuine_out = _submit(_unit_vec({0: 1.0}), "GENUINE", "subj_01")
    assert genuine_out["status"] == "accepted"
    assert genuine_out["diagnostics"]["ground_truth"] == "GENUINE"
    assert genuine_out["diagnostics"]["subject_alias"] == "subj_01"
    assert genuine_out["diagnostics"]["configured_threshold"] == pytest.approx(1.0)
    assert genuine_out["diagnostics"]["top1_distance"] == pytest.approx(0.0, abs=1e-4)
    assert genuine_out["diagnostics"]["top2_distance"] == pytest.approx(math.sqrt(2), abs=1e-3)
    assert genuine_out["diagnostics"]["candidate_frames"] > 0
    assert genuine_out["diagnostics"]["frontal_frames"] > 0
    assert genuine_out["isolation"] == {"official_trials_count": 0, "official_valid_trials": 0}

    unknown_out = _submit(_unit_vec({8: 1.0}), "UNKNOWN", "unk_01")
    assert unknown_out["status"] == "rejected"
    assert unknown_out["reason"] == "FACE_NOT_REGISTERED"
    assert unknown_out["diagnostics"]["ground_truth"] == "UNKNOWN"
    assert unknown_out["diagnostics"]["subject_alias"] == "unk_01"
    assert unknown_out["diagnostics"]["top1_distance"] == pytest.approx(math.sqrt(2), abs=1e-3)
    assert unknown_out["isolation"] == {"official_trials_count": 0, "official_valid_trials": 0}

    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 0
    finally:
        db.close()


def test_fa2_2_all_four_strategy_scores_recorded_with_pseudonyms(
    client: TestClient, auth_headers: dict, tmp_path: Path
):
    assert auth_headers["Authorization"].startswith("Bearer ")
    e1 = _seed_employee_with_poses(
        "STRAT01",
        "SubjekSatu",
        {
            "front": _unit_vec({0: 1.0}),
            "right": _unit_vec({0: math.cos(0.3), 1: -math.sin(0.3)}),
            "up": _unit_vec({0: math.cos(0.3), 2: math.sin(0.3)}),
            "down": _unit_vec({0: math.cos(0.3), 2: -math.sin(0.3)}),
            "left": _unit_vec({0: math.cos(0.55), 1: math.sin(0.55)}),
        },
    )
    e2 = _seed_employee_with_poses("STRAT02", "SubjekDua", {"front": _unit_vec({3: 1.0})})
    db = TestSessionLocal()
    try:
        client.app.state.embedding_cache.refresh(db)
        templates = client.app.state.embedding_cache.snapshot_templates()
        assert set(templates.keys()) == {e1, e2}
        assert len(templates[e1]) == 5
    finally:
        db.close()

    # Unknown impostor aligned toward extreme left pose -> flat_nearest accepts (<1.0), others reject (>1.0).
    impostor_vec = _unit_vec({0: math.cos(1.50), 1: math.sin(1.50)})

    # Unit check: production match_embeddings skips strategy_scores unless requested.
    prod_outcome = match_embeddings([impostor_vec], client.app.state.embedding_cache, threshold=1.0)
    assert prod_outcome.matched is True
    assert prod_outcome.diagnostics is not None
    assert prod_outcome.diagnostics.strategy_scores is None

    clip_path = tmp_path / "strat_repro.mp4"
    clip_path.write_bytes(_make_valid_mp4_bytes(tmp_path, num_frames=30, fps=20.0))
    client.app.state.detector.detect.return_value = [
        FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96)
    ]
    client.app.state.landmark_extractor = MagicMock()
    client.app.state.landmark_extractor.extract.return_value = MagicMock(
        points_px=np.zeros((468, 2), dtype=np.float32),
        width=160,
        height=120,
    )
    client.app.state.recognizer.embed_face.return_value = impostor_vec
    ears = iter([0.30, 0.30, 0.12, 0.12, 0.12, 0.30] + [0.30] * 60)
    yaws = iter([0.0] * 60)

    with (
        patch(
            "app.services.verification.landmarks_consistent_with_boxes",
            return_value=FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96),
        ),
        patch("app.services.verification.compute_ear", side_effect=lambda _pts: next(ears)),
        patch(
            "app.services.verification.estimate_yaw_deg",
            side_effect=lambda _pts, _w, _h, yaw_sign=1: next(yaws),
        ),
    ):
        out = run_repro_scan(
            base_url="/api/v1",
            device_key=settings.DEVICE_API_KEY,
            username="testadmin",
            password="testpass123",
            video_path=clip_path,
            ground_truth="UNKNOWN",
            subject_alias="unk_strat",
            force_kind="blink",
            http_client=client,
        )

    # Production matching behavior remains untouched (flat nearest matched at < 1.0).
    assert out["status"] == "accepted"
    strats = out["diagnostics"]["strategy_scores"]
    assert set(strats.keys()) == {
        "flat_nearest",
        "front_only",
        "normalized_centroid",
        "top2_pose_mean",
    }

    assert strats["flat_nearest"]["decision_under_threshold"] == "accepted"
    assert strats["flat_nearest"]["best_candidate_distance"] < 1.0
    assert strats["front_only"]["decision_under_threshold"] == "rejected"
    assert strats["front_only"]["best_candidate_distance"] > 1.0
    assert strats["normalized_centroid"]["decision_under_threshold"] == "rejected"
    assert strats["normalized_centroid"]["best_candidate_distance"] > 1.0
    assert strats["top2_pose_mean"]["decision_under_threshold"] == "rejected"
    assert strats["top2_pose_mean"]["best_candidate_distance"] > 1.0

    for entry in strats.values():
        assert entry["best_candidate_alias"].startswith("enrolled_")
        assert entry["second_candidate_alias"].startswith("enrolled_")
        assert entry["best_candidate_alias"] != entry["second_candidate_alias"]
        assert entry["configured_threshold"] == pytest.approx(1.0)
        assert "top1_employee_id" not in entry
        assert "top2_employee_id" not in entry

    # Also persisted identically inside metrics_json["diagnostic_telemetry"] on attempt row.
    db = TestSessionLocal()
    try:
        attempt = db.query(VerificationAttempt).order_by(VerificationAttempt.id.desc()).first()
        assert attempt is not None
        assert attempt.is_trial is False
        parsed = json.loads(attempt.metrics_json)
        assert parsed["diagnostic_telemetry"]["strategy_scores"] == strats
        assert db.query(AttendanceRecord).count() == 0
    finally:
        db.close()


def test_fa2_2_harness_deterministic_turn_direction(
    client: TestClient, auth_headers: dict, tmp_path: Path
):
    assert auth_headers["Authorization"].startswith("Bearer ")
    _seed_employee_with_poses("TURN01", "SubjekTurn", {"front": _unit_vec({0: 1.0})})
    db = TestSessionLocal()
    try:
        client.app.state.embedding_cache.refresh(db)
    finally:
        db.close()

    clip_path = tmp_path / "turn_repro.mp4"
    clip_path.write_bytes(_make_valid_mp4_bytes(tmp_path, num_frames=30, fps=20.0))

    with pytest.raises(ValueError, match="--force-kind turn"):
        run_repro_scan(
            base_url="/api/v1",
            device_key=settings.DEVICE_API_KEY,
            username="testadmin",
            password="testpass123",
            video_path=clip_path,
            ground_truth="GENUINE",
            subject_alias="subj_01",
            force_kind="blink",
            turn_direction="left_right",
            http_client=client,
        )

    client.app.state.detector.detect.return_value = [
        FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96)
    ]
    client.app.state.landmark_extractor = MagicMock()
    client.app.state.landmark_extractor.extract.return_value = MagicMock(
        points_px=np.zeros((468, 2), dtype=np.float32),
        width=160,
        height=120,
    )
    client.app.state.recognizer.embed_face.return_value = _unit_vec({0: 1.0})

    # Left (-32 deg) then center (0 deg) then right (+32 deg) satisfies ("left", "right").
    yaw_seq = [0.0] * 4 + [-32.0] * 6 + [0.0] * 4 + [32.0] * 6 + [0.0] * 40
    yaw_iter = iter(yaw_seq)
    with (
        patch(
            "app.services.verification.landmarks_consistent_with_boxes",
            return_value=FaceBox(x1=20, y1=10, x2=140, y2=110, conf=0.96),
        ),
        patch("app.services.verification.compute_ear", return_value=0.30),
        patch(
            "app.services.verification.estimate_yaw_deg",
            side_effect=lambda _pts, _w, _h, yaw_sign=1: next(yaw_iter),
        ),
    ):
        out = run_repro_scan(
            base_url="/api/v1",
            device_key=settings.DEVICE_API_KEY,
            username="testadmin",
            password="testpass123",
            video_path=clip_path,
            ground_truth="GENUINE",
            subject_alias="subj_01",
            force_kind="turn",
            turn_direction="left_right",
            http_client=client,
        )

    assert out["challenge_kind"] == "turn"
    assert out["challenge_sequence"] == ["left", "right"]
    assert out["challenge_attempts"] >= 1
    assert out["submission_mode"] == "prerecorded_file_submission"
    assert out["status"] == "accepted"
    assert out["diagnostics"]["liveness_outcome"] == "passed"
    assert out["diagnostics"]["strategy_scores"] is not None
