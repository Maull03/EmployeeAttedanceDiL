"""Deterministic unit tests for EAR, blink detection, solvePnP yaw, and active liveness."""
from __future__ import annotations

import math

import cv2
import numpy as np
import pytest

from app.services.liveness import (
    _MODEL_POINTS_3D,
    _PNP_LANDMARK_INDICES,
    LEFT_EYE_INDICES,
    RIGHT_EYE_INDICES,
    compute_ear,
    detect_blinks,
    detect_turn_sequence,
    estimate_yaw_deg,
    evaluate_liveness,
)


def _make_eye_landmarks(ear_open: bool = True) -> np.ndarray:
    pts = np.zeros((468, 3), dtype=np.float32)
    dy = 6.0 if ear_open else 1.0  # horiz=20 -> open EAR=0.30, closed EAR=0.05

    for eye in (RIGHT_EYE_INDICES, LEFT_EYE_INDICES):
        p1, p2, p3, p4, p5, p6 = eye
        cx = 100.0 if eye is RIGHT_EYE_INDICES else 200.0
        cy = 100.0
        pts[p1] = (cx - 10.0, cy, 0.0)
        pts[p4] = (cx + 10.0, cy, 0.0)
        pts[p2] = (cx - 3.0, cy - dy, 0.0)
        pts[p6] = (cx - 3.0, cy + dy, 0.0)
        pts[p3] = (cx + 3.0, cy - dy, 0.0)
        pts[p5] = (cx + 3.0, cy + dy, 0.0)
    return pts


def _make_yaw_landmarks(yaw_deg: float, width: int = 480, height: int = 640) -> np.ndarray:
    pts = np.zeros((468, 3), dtype=np.float32)
    rad = math.radians(yaw_deg)
    rot_y = np.array(
        [
            [math.cos(rad), 0.0, math.sin(rad)],
            [0.0, 1.0, 0.0],
            [-math.sin(rad), 0.0, math.cos(rad)],
        ],
        dtype=np.float64,
    )
    rvec, _ = cv2.Rodrigues(rot_y)
    tvec = np.array([[0.0], [0.0], [1000.0]], dtype=np.float64)
    cam = np.array(
        [[float(width), 0.0, width / 2.0], [0.0, float(width), height / 2.0], [0.0, 0.0, 1.0]],
        dtype=np.float64,
    )
    projected, _ = cv2.projectPoints(_MODEL_POINTS_3D, rvec, tvec, cam, np.zeros((4, 1)))
    for idx, pt in zip(_PNP_LANDMARK_INDICES, projected.reshape(-1, 2)):
        pts[idx] = (float(pt[0]), float(pt[1]), 0.0)
    pts[234] = (width * 0.25, height * 0.5, 0.0)
    pts[454] = (width * 0.75, height * 0.5, 0.0)
    return pts


def test_compute_ear_open_vs_closed():
    open_ear = compute_ear(_make_eye_landmarks(ear_open=True))
    closed_ear = compute_ear(_make_eye_landmarks(ear_open=False))
    assert open_ear is not None and open_ear == pytest.approx(0.6, abs=0.01)
    assert closed_ear is not None and closed_ear == pytest.approx(0.1, abs=0.01)

    # Degenerate zero horizontal span returns None
    bad = np.zeros((468, 3), dtype=np.float32)
    assert compute_ear(bad) is None


def test_detect_blinks_rules():
    # Valid 3-frame blink after open eyes
    valid = [(0.0, 0.3), (0.03, 0.3), (0.06, 0.12), (0.09, 0.11), (0.12, 0.13), (0.15, 0.3)]
    assert detect_blinks(valid, threshold=0.2, min_frames=2, max_frames=15) == [0.06]

    # Single closed frame (< min_frames=2) ignored
    one_frame = [(0.0, 0.3), (0.03, 0.12), (0.06, 0.3)]
    assert detect_blinks(one_frame, threshold=0.2, min_frames=2, max_frames=15) == []

    # Too long closure (> max_frames=15) ignored
    too_long = [(0.0, 0.3)] + [(i * 0.03, 0.1) for i in range(1, 20)] + [(0.6, 0.3)]
    assert detect_blinks(too_long, threshold=0.2, min_frames=2, max_frames=15) == []

    # Always closed (no open eye before dip) ignored
    never_opened = [(0.0, 0.1), (0.03, 0.1), (0.06, 0.1), (0.09, 0.3)]
    assert detect_blinks(never_opened, threshold=0.2, min_frames=2, max_frames=15) == []

    # Missing frames reset closure run
    gapped = [(0.0, 0.3), (0.03, 0.1), (0.06, None), (0.09, 0.1), (0.12, 0.3)]
    assert detect_blinks(gapped, threshold=0.2, min_frames=2, max_frames=15) == []


def test_estimate_yaw_deg_solvepnp_and_sign():
    pts_0 = _make_yaw_landmarks(0.0)
    pts_pos = _make_yaw_landmarks(30.0)
    pts_neg = _make_yaw_landmarks(-30.0)

    assert estimate_yaw_deg(pts_0, 480, 640, yaw_sign=1) == pytest.approx(0.0, abs=1.0)
    assert estimate_yaw_deg(pts_pos, 480, 640, yaw_sign=1) == pytest.approx(30.0, abs=1.5)
    assert estimate_yaw_deg(pts_neg, 480, 640, yaw_sign=1) == pytest.approx(-30.0, abs=1.5)
    assert estimate_yaw_deg(pts_pos, 480, 640, yaw_sign=-1) == pytest.approx(-30.0, abs=1.5)


def test_detect_turn_sequence_order_and_window():
    lr_series = [
        (0.2, 0.0),
        (0.5, -28.0),
        (0.53, -30.0),
        (1.0, 0.0),
        (1.5, 27.0),
        (1.53, 29.0),
    ]
    events = detect_turn_sequence(lr_series, sequence=("left", "right"), threshold_deg=25.0, window_seconds=5.0)
    assert len(events) == 2
    assert events[0]["direction"] == "left"
    assert events[1]["direction"] == "right"

    # Opposite order fails left->right
    rl_only = [(0.5, 28.0), (0.53, 30.0), (1.5, -28.0), (1.53, -30.0)]
    assert detect_turn_sequence(rl_only, sequence=("left", "right")) == []
    assert len(detect_turn_sequence(rl_only, sequence=("right", "left"))) == 2

    # Insufficient angle (< 25 deg) fails
    shallow = [(0.5, -20.0), (0.53, -21.0), (1.5, 20.0), (1.53, 22.0)]
    assert detect_turn_sequence(shallow, sequence=("left", "right"), threshold_deg=25.0) == []

    # Turn after 5s timeout fails
    late = [(0.5, -28.0), (0.53, -29.0), (5.5, 28.0), (5.53, 29.0)]
    assert detect_turn_sequence(late, sequence=("left", "right"), window_seconds=5.0) == []


def test_evaluate_liveness_outcomes():
    ear_ok = [(i * 0.1, 0.3) for i in range(20)]
    ear_ok[5] = (0.5, 0.1)
    ear_ok[6] = (0.6, 0.1)
    yaw_flat = [(i * 0.1, 1.0) for i in range(20)]

    res_blink = evaluate_liveness(
        challenge_kind="blink",
        sequence=None,
        ear_series=ear_ok,
        yaw_series=yaw_flat,
        fps=30.0,
    )
    assert res_blink.passed is True
    assert res_blink.metrics.blink_count == 1

    res_no_blink = evaluate_liveness(
        challenge_kind="blink",
        sequence=None,
        ear_series=[(i * 0.1, 0.3) for i in range(20)],
        yaw_series=yaw_flat,
        fps=30.0,
    )
    assert res_no_blink.passed is False
    assert res_no_blink.reason == "NO_BLINK_DETECTED"

    # Insufficient face presence
    res_sparse = evaluate_liveness(
        challenge_kind="blink",
        sequence=None,
        ear_series=[(0.0, 0.3)] + [(i * 0.1, None) for i in range(1, 20)],
        yaw_series=[(0.0, 0.0)] + [(i * 0.1, None) for i in range(1, 20)],
        fps=30.0,
    )
    assert res_sparse.passed is False
    assert res_sparse.reason == "INSUFFICIENT_FACE_FRAMES"

