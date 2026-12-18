"""Biometric & liveness evaluation service: trial queries, FAR/FRR, EER, matrix, CSV."""
from __future__ import annotations

import csv
import io
import json
from collections import defaultdict
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.db.models import VerificationAttempt
from app.services.attendance_service import to_wib_iso

SCENARIOS: tuple[str, ...] = ("REAL", "PRINT", "SCREEN")
TARGET_EMPLOYEES = 7
TARGET_PER_SCENARIO = 56
TARGET_TOTAL_TRIALS = 168

SCENARIO_VARIANTS: dict[str, tuple[str, ...]] = {
    "REAL": ("REPEAT_1", "REPEAT_2"),
    "PRINT": ("4R", "A4"),
    "SCREEN": ("PHOTO", "VIDEO"),
}
LIGHTINGS: tuple[str, ...] = ("BRIGHT", "DIM")
DISTANCES: tuple[int, ...] = (50, 100)


def _wib_tz() -> ZoneInfo:
    return ZoneInfo(settings.TIMEZONE)


def _parse_metrics(metrics_json: str | None) -> dict:
    if not metrics_json:
        return {}
    try:
        parsed = json.loads(metrics_json)
        return parsed if isinstance(parsed, dict) else {}
    except (json.JSONDecodeError, TypeError):
        return {}


def _pct(numerator: int, denominator: int) -> float:
    if denominator <= 0:
        return 0.0
    return round((numerator / denominator) * 100.0, 1)


def _is_genuine_accepted(attempt: VerificationAttempt) -> bool:
    """For REAL trials, accepted requires matching the labeled subject when provided."""
    if not attempt.accepted:
        return False
    if attempt.subject_employee_id is None:
        return True
    return attempt.matched_employee_id == attempt.subject_employee_id


def _is_misidentified_real(attempt: VerificationAttempt) -> bool:
    """True when a REAL trial matched a different registered employee."""
    return (
        attempt.scenario == "REAL"
        and bool(attempt.accepted)
        and attempt.subject_employee_id is not None
        and attempt.matched_employee_id is not None
        and attempt.matched_employee_id != attempt.subject_employee_id
    )


def _is_reproduction_attempt(attempt: VerificationAttempt) -> bool:
    """Identify Phase FA-2 controlled reproduction records kept out of official KPIs."""
    parsed = _parse_metrics(attempt.metrics_json)
    if parsed.get("diagnostic_repro") is True:
        return True
    note = (attempt.note or "").strip().lower()
    return note.startswith("repro_")


def _trial_to_dict(attempt: VerificationAttempt) -> dict:
    parsed_metrics = _parse_metrics(attempt.metrics_json)
    return {
        "id": attempt.id,
        "scenario": attempt.scenario,
        "variant": attempt.variant,
        "lighting": attempt.lighting,
        "distance_cm": attempt.distance_cm,
        "subject_employee_id": attempt.subject_employee_id,
        "note": attempt.note,
        "status": "accepted" if attempt.accepted else "rejected",
        "reason": attempt.reason,
        "created_at": to_wib_iso(attempt.created_at) or "",
        "challenge_kind": attempt.challenge_kind,
        "match_distance": attempt.match_distance,
        "matched_employee_id": attempt.matched_employee_id,
        "liveness_passed": attempt.liveness_passed,
        "processing_ms": attempt.processing_ms,
        "is_valid_trial": attempt.is_valid_trial,
        "metrics": parsed_metrics or None,
    }


def list_trials(
    db: Session,
    *,
    scenario: str | None = None,
    subject_employee_id: int | None = None,
    lighting: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    include_invalid: bool = True,
    include_repro: bool = False,
    limit: int = 200,
    offset: int = 0,
) -> list[dict]:
    """Return stored evaluation trials ordered newest-first with optional filters."""
    q = db.query(VerificationAttempt).filter(VerificationAttempt.is_trial.is_(True))

    if scenario is not None:
        q = q.filter(VerificationAttempt.scenario == scenario)
    if subject_employee_id is not None:
        q = q.filter(VerificationAttempt.subject_employee_id == subject_employee_id)
    if lighting is not None:
        q = q.filter(VerificationAttempt.lighting == lighting)
    if not include_invalid:
        q = q.filter(VerificationAttempt.is_valid_trial.is_(True))

    wib = _wib_tz()
    if date_from is not None:
        start_utc = datetime.combine(date_from, time.min, tzinfo=wib).astimezone(timezone.utc)
        q = q.filter(VerificationAttempt.created_at >= start_utc)
    if date_to is not None:
        end_utc = datetime.combine(date_to, time.max, tzinfo=wib).astimezone(timezone.utc)
        q = q.filter(VerificationAttempt.created_at <= end_utc)

    rows = q.order_by(VerificationAttempt.created_at.desc(), VerificationAttempt.id.desc()).all()
    if not include_repro:
        rows = [row for row in rows if not _is_reproduction_attempt(row)]
    rows = rows[offset : offset + limit]
    return [_trial_to_dict(row) for row in rows]


def delete_trial(db: Session, trial_id: int) -> None:
    """Delete an explicitly selected evaluation trial without touching attendance or embeddings."""
    attempt = db.get(VerificationAttempt, trial_id)
    if attempt is None or not attempt.is_trial:
        raise AppError(404, "NOT_FOUND", "Data percobaan evaluasi tidak ditemukan.")
    db.delete(attempt)
    db.commit()


def compute_eer(
    genuine_distances: list[float],
    impostor_distances: list[float],
) -> dict:
    """Compute Equal Error Rate by sweeping decision threshold over match distances.

    Verification rule in matcher.py accepts when distance < threshold.
    Returns unavailable status if genuine or impostor distance samples are missing.
    """
    n_gen = len(genuine_distances)
    n_imp = len(impostor_distances)
    if n_gen == 0 or n_imp == 0:
        missing = []
        if n_gen == 0:
            missing.append("genuine (REAL) match_distance samples")
        if n_imp == 0:
            missing.append("impostor/spoof (PRINT/SCREEN) match_distance samples")
        return {
            "available": False,
            "reason": (
                "Insufficient distance data for EER: missing " + " and ".join(missing) + "."
            ),
            "eer_percent": None,
            "threshold": None,
            "far_at_threshold_percent": None,
            "frr_at_threshold_percent": None,
            "genuine_distance_count": n_gen,
            "impostor_distance_count": n_imp,
        }

    unique_sorted = sorted(set(genuine_distances + impostor_distances))
    candidates: list[float] = [max(0.0, unique_sorted[0] - 0.01)]
    for i in range(len(unique_sorted) - 1):
        candidates.append((unique_sorted[i] + unique_sorted[i + 1]) / 2.0)
    candidates.append(unique_sorted[-1] + 0.01)

    best_thr = candidates[0]
    best_far = 0.0
    best_frr = 1.0
    best_gap = float("inf")
    best_avg = float("inf")

    for thr in candidates:
        frr = sum(1 for d in genuine_distances if d >= thr) / n_gen
        far = sum(1 for d in impostor_distances if d < thr) / n_imp
        gap = abs(far - frr)
        avg = (far + frr) / 2.0
        if gap < best_gap - 1e-12 or (abs(gap - best_gap) <= 1e-12 and avg < best_avg):
            best_gap = gap
            best_avg = avg
            best_thr = thr
            best_far = far
            best_frr = frr

    return {
        "available": True,
        "reason": None,
        "eer_percent": round(((best_far + best_frr) / 2.0) * 100.0, 2),
        "threshold": round(best_thr, 4),
        "far_at_threshold_percent": round(best_far * 100.0, 2),
        "frr_at_threshold_percent": round(best_frr * 100.0, 2),
        "genuine_distance_count": n_gen,
        "impostor_distance_count": n_imp,
    }


def _bump_bucket(bucket: dict, key: str, accepted: bool) -> None:
    if key not in bucket:
        bucket[key] = {"total": 0, "accepted": 0, "rejected": 0}
    bucket[key]["total"] += 1
    if accepted:
        bucket[key]["accepted"] += 1
    else:
        bucket[key]["rejected"] += 1


def compute_summary(db: Session) -> dict:
    """Aggregate real stored trials into scenario metrics, breakdown, EER, and matrix check."""
    trials = [
        row
        for row in db.query(VerificationAttempt)
        .filter(VerificationAttempt.is_trial.is_(True))
        .all()
        if not _is_reproduction_attempt(row)
    ]

    scenarios_out: dict[str, dict] = {}
    by_variant: dict[str, dict] = {}
    by_lighting: dict[str, dict] = {}
    by_distance: dict[str, dict] = {}
    by_challenge_kind: dict[str, dict] = {}
    by_cell: dict[str, dict] = {}

    genuine_distances: list[float] = []
    impostor_distances: list[float] = []
    valid_cells_counts: dict[str, int] = defaultdict(int)
    zero_denominator_scenarios: list[str] = []

    genuine_total = 0
    genuine_accepted = 0
    genuine_rejected = 0
    attack_total = 0
    attack_accepted = 0
    attack_rejected = 0
    total_technical_excluded = 0

    for scen in SCENARIOS:
        scen_rows = [r for r in trials if r.scenario == scen]
        technical_excluded = sum(1 for r in scen_rows if not r.is_valid_trial)
        total_technical_excluded += technical_excluded
        valid_rows = [r for r in scen_rows if r.is_valid_trial]

        total = len(valid_rows)
        if total == 0:
            zero_denominator_scenarios.append(scen)

        accepted = 0
        rejected = 0
        liveness_rejected = 0
        identity_rejected = 0
        misidentified = 0
        other_rejected = 0

        for row in valid_rows:
            if scen == "REAL":
                row_acc = _is_genuine_accepted(row)
                if _is_misidentified_real(row):
                    misidentified += 1
                if row_acc:
                    accepted += 1
                    genuine_accepted += 1
                else:
                    rejected += 1
                    genuine_rejected += 1
                genuine_total += 1

                if row.match_distance is not None and not _is_misidentified_real(row):
                    genuine_distances.append(float(row.match_distance))
            else:
                # Attack trials count any accepted attempt as a false acceptance.
                row_acc = bool(row.accepted)
                if row_acc:
                    accepted += 1
                    attack_accepted += 1
                else:
                    rejected += 1
                    attack_rejected += 1
                attack_total += 1

                if row.match_distance is not None:
                    impostor_distances.append(float(row.match_distance))

            if not row_acc and not _is_misidentified_real(row):
                if row.reason == "LIVENESS_FAILED":
                    liveness_rejected += 1
                elif row.reason in ("FACE_NOT_REGISTERED", "FACE_INCONSISTENT"):
                    identity_rejected += 1
                else:
                    other_rejected += 1

            if row.variant:
                _bump_bucket(by_variant, row.variant, row_acc)
            if row.lighting:
                _bump_bucket(by_lighting, row.lighting, row_acc)
            if row.distance_cm is not None:
                _bump_bucket(by_distance, str(row.distance_cm), row_acc)
            if row.challenge_kind:
                _bump_bucket(by_challenge_kind, row.challenge_kind, row_acc)
            if row.variant and row.lighting and row.distance_cm is not None:
                cell_key = f"{scen}|{row.variant}|{row.lighting}|{row.distance_cm}"
                _bump_bucket(by_cell, cell_key, row_acc)
                valid_cells_counts[cell_key] += 1

        if scen == "REAL":
            far_pct = 0.0
            frr_pct = _pct(rejected, total)
            arr_pct = 0.0
            acc_pct = _pct(accepted, total)
        else:
            far_pct = _pct(accepted, total)
            frr_pct = 0.0
            arr_pct = _pct(rejected, total)
            acc_pct = arr_pct

        scenarios_out[scen] = {
            "total": total,
            "accepted": accepted,
            "rejected": rejected,
            "far_percent": far_pct,
            "frr_percent": frr_pct,
            "attack_rejection_rate_percent": arr_pct,
            "liveness_rejected": liveness_rejected,
            "identity_rejected": identity_rejected,
            "misidentified": misidentified,
            "other_rejected": other_rejected,
            "technical_excluded": technical_excluded,
            "accuracy_percent": acc_pct,
        }

    incomplete_cells: list[dict] = []
    for scen in SCENARIOS:
        for var in SCENARIO_VARIANTS[scen]:
            for light in LIGHTINGS:
                for dist in DISTANCES:
                    cell_key = f"{scen}|{var}|{light}|{dist}"
                    actual = valid_cells_counts.get(cell_key, 0)
                    if actual < TARGET_EMPLOYEES:
                        incomplete_cells.append(
                            {
                                "cell": cell_key,
                                "actual": actual,
                                "expected": TARGET_EMPLOYEES,
                            }
                        )

    total_valid = genuine_total + attack_total
    incomplete_scenarios = [
        scen for scen in SCENARIOS if scenarios_out[scen]["total"] < TARGET_PER_SCENARIO
    ]
    missing_per_scenario = {
        scen: max(0, TARGET_PER_SCENARIO - scenarios_out[scen]["total"])
        for scen in SCENARIOS
    }
    matrix_complete = (
        total_valid >= TARGET_TOTAL_TRIALS
        and len(incomplete_scenarios) == 0
        and len(incomplete_cells) == 0
    )

    overall_accuracy = (
        round(((genuine_accepted + attack_rejected) / total_valid) * 100.0, 1)
        if total_valid > 0
        else 0.0
    )

    eer_info = compute_eer(genuine_distances, impostor_distances)

    return {
        "target_per_scenario": TARGET_PER_SCENARIO,
        "scenarios": scenarios_out,
        "breakdown": {
            "by_variant": by_variant,
            "by_lighting": by_lighting,
            "by_distance": by_distance,
            "by_challenge_kind": by_challenge_kind,
            "by_cell": by_cell,
            "overall": {
                "total_trials_recorded": len(trials),
                "total_valid_trials": total_valid,
                "total_target_trials": TARGET_TOTAL_TRIALS,
                "technical_excluded": total_technical_excluded,
                "genuine_total": genuine_total,
                "genuine_accepted": genuine_accepted,
                "genuine_rejected": genuine_rejected,
                "frr_percent": _pct(genuine_rejected, genuine_total),
                "attack_total": attack_total,
                "attack_accepted": attack_accepted,
                "attack_rejected": attack_rejected,
                "far_percent": _pct(attack_accepted, attack_total),
                "attack_rejection_rate_percent": _pct(attack_rejected, attack_total),
                "overall_accuracy_percent": overall_accuracy,
                "zero_denominator_scenarios": zero_denominator_scenarios,
            },
            "experiment_matrix": {
                "complete": matrix_complete,
                "target_total": TARGET_TOTAL_TRIALS,
                "actual_valid_total": total_valid,
                "incomplete_scenarios": incomplete_scenarios,
                "missing_per_scenario": missing_per_scenario,
                "expected_cell_count": len(SCENARIOS) * 2 * 2 * 2,
                "incomplete_cells_count": len(incomplete_cells),
                "incomplete_cells": incomplete_cells,
            },
            "eer": eer_info,
        },
    }


def _safe_csv_text(value: str | None) -> str:
    """Neutralize spreadsheet formula prefixes in untrusted free-text cells."""
    if value is None:
        return ""
    if value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def _csv_val(val: object) -> object:
    return "" if val is None else val


def export_trials_csv(db: Session) -> str:
    """Render stored evaluation trials to a UTF-8 CSV string."""
    rows = [
        row
        for row in db.query(VerificationAttempt)
        .filter(VerificationAttempt.is_trial.is_(True))
        .order_by(VerificationAttempt.created_at.asc(), VerificationAttempt.id.asc())
        .all()
        if not _is_reproduction_attempt(row)
    ]

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "id",
            "created_at",
            "attendance_type",
            "challenge_kind",
            "scenario",
            "variant",
            "lighting",
            "distance_cm",
            "subject_employee_id",
            "matched_employee_id",
            "status",
            "reason",
            "is_valid_trial",
            "liveness_passed",
            "liveness_reason",
            "match_distance",
            "consistency_max_dist",
            "processing_ms",
            "effective_fps",
            "decode_ms",
            "yolo_ms",
            "landmarks_ms",
            "liveness_ms",
            "facenet_ms",
            "match_ms",
            "frames_total",
            "frames_with_face",
            "ear_min",
            "ear_max",
            "yaw_min",
            "yaw_max",
            "blink_count",
            "note",
        ]
    )

    for row in rows:
        metrics = _parse_metrics(row.metrics_json)
        live_m = metrics.get("liveness")
        if not isinstance(live_m, dict):
            live_m = {}

        writer.writerow(
            [
                row.id,
                to_wib_iso(row.created_at) or "",
                _csv_val(row.attendance_type),
                _csv_val(row.challenge_kind),
                _csv_val(row.scenario),
                _csv_val(row.variant),
                _csv_val(row.lighting),
                _csv_val(row.distance_cm),
                _csv_val(row.subject_employee_id),
                _csv_val(row.matched_employee_id),
                "accepted" if row.accepted else "rejected",
                _csv_val(row.reason),
                row.is_valid_trial,
                _csv_val(row.liveness_passed),
                _csv_val(row.liveness_reason),
                _csv_val(row.match_distance),
                _csv_val(metrics.get("consistency_max_dist")),
                _csv_val(row.processing_ms),
                _csv_val(metrics.get("effective_fps")),
                _csv_val(metrics.get("decode_ms")),
                _csv_val(metrics.get("yolo_ms")),
                _csv_val(metrics.get("landmarks_ms")),
                _csv_val(metrics.get("liveness_ms")),
                _csv_val(metrics.get("facenet_ms")),
                _csv_val(metrics.get("match_ms")),
                _csv_val(live_m.get("frames_total")),
                _csv_val(live_m.get("frames_with_face")),
                _csv_val(live_m.get("ear_min")),
                _csv_val(live_m.get("ear_max")),
                _csv_val(live_m.get("yaw_min")),
                _csv_val(live_m.get("yaw_max")),
                _csv_val(live_m.get("blink_count")),
                _safe_csv_text(row.note),
            ]
        )

    return buf.getvalue()

