"""Attendance business logic: check-in / check-out rules, WIB timezone, duplicate prevention."""
from __future__ import annotations

import json
import threading
from dataclasses import asdict, is_dataclass
from datetime import datetime, time, timezone
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.db.models import AttendanceRecord, Employee, VerificationAttempt
from app.services.verification import VerificationResult

_ATTENDANCE_WRITE_LOCK = threading.Lock()


def _wib_tz() -> ZoneInfo:
    return ZoneInfo(settings.TIMEZONE)


def _work_tz() -> ZoneInfo:
    return ZoneInfo(settings.WORK_TIMEZONE)


def _parse_hhmm(value: str) -> tuple[int, int]:
    parts = value.strip().split(":")
    if len(parts) != 2:
        raise ValueError(f"Invalid HH:MM schedule value: {value}")
    return int(parts[0]), int(parts[1])


def classify_check_in(ts: datetime) -> Literal["ON_TIME", "LATE"]:
    """Classify check-in timestamp in WORK_TIMEZONE: <= WORK_START_TIME is ON_TIME."""
    aware = ts.replace(tzinfo=timezone.utc) if ts.tzinfo is None else ts
    local_time = aware.astimezone(_work_tz()).time()
    start_h, start_m = _parse_hhmm(settings.WORK_START_TIME)
    return "ON_TIME" if local_time <= time(start_h, start_m, 0) else "LATE"


def classify_check_out(ts: datetime) -> Literal["EARLY_DEPARTURE", "ON_TIME"]:
    """Classify check-out timestamp in WORK_TIMEZONE: < WORK_END_TIME is EARLY_DEPARTURE."""
    aware = ts.replace(tzinfo=timezone.utc) if ts.tzinfo is None else ts
    local_time = aware.astimezone(_work_tz()).time()
    end_h, end_m = _parse_hhmm(settings.WORK_END_TIME)
    return "EARLY_DEPARTURE" if local_time < time(end_h, end_m, 0) else "ON_TIME"


def today_wib() -> str:
    """Return current WIB work-date as 'YYYY-MM-DD'."""
    return datetime.now(_wib_tz()).date().isoformat()


def now_utc() -> datetime:
    """Return timezone-aware current UTC datetime."""
    return datetime.now(tz=timezone.utc)


def to_wib_iso(dt: datetime | None) -> str | None:
    """Format a datetime (aware or naive-assumed-UTC) to ISO-8601 with +07:00 offset."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(_wib_tz()).isoformat()


def get_or_create_today_record(
    db: Session,
    employee_id: int,
    *,
    work_date: str | None = None,
) -> AttendanceRecord:
    """Return today's AttendanceRecord for employee, creating one if absent."""
    target_date = work_date or today_wib()
    record = (
        db.query(AttendanceRecord)
        .filter_by(employee_id=employee_id, work_date=target_date)
        .first()
    )
    if record is None:
        record = AttendanceRecord(employee_id=employee_id, work_date=target_date)
        db.add(record)
        db.flush()
    return record


def serialize_liveness_metrics(metrics_obj: object) -> dict | object:
    """Convert a LivenessMetrics dataclass (or dict) into JSON-serializable dict."""
    if is_dataclass(metrics_obj) and not isinstance(metrics_obj, type):
        return asdict(metrics_obj)
    return metrics_obj


def record_check_in(
    db: Session,
    employee_id: int,
    *,
    match_distance: float | None = None,
    at: datetime | None = None,
) -> AttendanceRecord:
    """Write check-in timestamp for current WIB work-date.

    Raises AppError 409 ALREADY_CHECKED_IN if already checked in today.
    Serialized by lock and IntegrityError fallback for concurrent safety.
    """
    ts = at or now_utc()
    work_date = ts.astimezone(_wib_tz()).date().isoformat() if at is not None else today_wib()
    with _ATTENDANCE_WRITE_LOCK:
        try:
            record = (
                db.query(AttendanceRecord)
                .filter_by(employee_id=employee_id, work_date=work_date)
                .first()
            )
            if record is not None and record.check_in_at is not None:
                raise AppError(
                    409, "ALREADY_CHECKED_IN", "Anda sudah absen masuk hari ini."
                )
            check_in_status = classify_check_in(ts)
            if record is None:
                record = AttendanceRecord(
                    employee_id=employee_id,
                    work_date=work_date,
                    check_in_at=ts,
                    check_in_distance=match_distance,
                    check_in_status=check_in_status,
                )
                db.add(record)
            else:
                record.check_in_at = ts
                record.check_in_distance = match_distance
                record.check_in_status = check_in_status
            db.commit()
            db.refresh(record)
            return record
        except IntegrityError:
            db.rollback()
            existing = (
                db.query(AttendanceRecord)
                .filter_by(employee_id=employee_id, work_date=work_date)
                .first()
            )
            if existing and existing.check_in_at is not None:
                raise AppError(
                    409, "ALREADY_CHECKED_IN", "Anda sudah absen masuk hari ini."
                )
            raise


def record_check_out(
    db: Session,
    employee_id: int,
    *,
    match_distance: float | None = None,
    at: datetime | None = None,
) -> AttendanceRecord:
    """Write check-out timestamp for current WIB work-date.

    Raises AppError 409 NOT_CHECKED_IN if no check-in found,
    or ALREADY_CHECKED_OUT if already checked out.
    """
    ts = at or now_utc()
    work_date = ts.astimezone(_wib_tz()).date().isoformat() if at is not None else today_wib()
    with _ATTENDANCE_WRITE_LOCK:
        record = (
            db.query(AttendanceRecord)
            .filter_by(employee_id=employee_id, work_date=work_date)
            .first()
        )
        if record is None or record.check_in_at is None:
            raise AppError(409, "NOT_CHECKED_IN", "Belum ada absen masuk hari ini.")
        if record.check_out_at is not None:
            raise AppError(
                409, "ALREADY_CHECKED_OUT", "Anda sudah absen pulang hari ini."
            )
        record.check_out_at = ts
        record.check_out_distance = match_distance
        record.check_out_status = classify_check_out(ts)
        db.commit()
        db.refresh(record)
        return record


def get_today_attendance_summary(db: Session) -> list[dict]:
    """Return today's WIB attendance status for all active employees."""
    work_date = today_wib()
    employees = (
        db.query(Employee)
        .filter(Employee.is_active.is_(True))
        .order_by(Employee.id.asc())
        .all()
    )
    records = (
        db.query(AttendanceRecord)
        .filter_by(work_date=work_date)
        .all()
    )
    records_by_emp = {rec.employee_id: rec for rec in records}

    items: list[dict] = []
    for emp in employees:
        rec = records_by_emp.get(emp.id)
        items.append(
            {
                "employee_id": emp.id,
                "full_name": emp.full_name,
                "employee_code": emp.employee_code,
                "work_date": work_date,
                "check_in_at": to_wib_iso(rec.check_in_at) if rec else None,
                "check_out_at": to_wib_iso(rec.check_out_at) if rec else None,
                "check_in_status": rec.check_in_status if rec else None,
                "check_out_status": rec.check_out_status if rec else None,
            }
        )
    return items


def write_verification_attempt(
    db: Session,
    result: VerificationResult,
    *,
    accepted_override: bool | None = None,
    reason_override: str | None = None,
    is_trial: bool = False,
    scenario: str | None = None,
    variant: str | None = None,
    lighting: str | None = None,
    distance_cm: int | None = None,
    subject_employee_id: int | None = None,
    note: str | None = None,
) -> VerificationAttempt:
    """Persist a VerificationAttempt record for every pipeline call."""
    timings = result.timings
    final_accepted = result.accepted if accepted_override is None else accepted_override
    final_reason = result.reason if reason_override is None else reason_override

    # Leave unexecuted stages as None so metrics distinguish skipped steps from 0ms work.
    ran_decode = result.reason != "CHALLENGE_EXPIRED"
    ran_yolo = ran_decode and result.reason != "VIDEO_INVALID"
    ran_landmarks_liveness = result.liveness is not None or (
        ran_yolo and result.reason not in ("NO_FACE", "MULTIPLE_FACES")
    )
    ran_facenet = ran_landmarks_liveness and result.reason != "LIVENESS_FAILED" and (
        result.liveness is None or result.liveness.passed
    )
    ran_match = ran_facenet and (
        result.match_distance is not None
        or result.reason == "FACE_NOT_REGISTERED"
        or final_accepted
    )

    metrics: dict = {
        "decode_ms": timings.decode_ms if ran_decode else None,
        "yolo_ms": timings.yolo_ms if ran_yolo else None,
        "landmarks_ms": timings.landmarks_ms if ran_landmarks_liveness else None,
        "liveness_ms": timings.liveness_ms if ran_landmarks_liveness else None,
        "facenet_ms": timings.facenet_ms if ran_facenet else None,
        "match_ms": timings.match_ms if ran_match else None,
        "total_ms": timings.total_ms,
        "effective_fps": timings.effective_fps if ran_yolo and timings.effective_fps > 0 else None,
        "match_distance": result.match_distance,
        "consistency_max_dist": result.consistency_max_dist,
    }
    if result.liveness is not None:
        metrics["liveness"] = serialize_liveness_metrics(result.liveness.metrics)
        metrics["liveness_events"] = list(result.liveness.events)

    attempt = VerificationAttempt(
        attendance_type=result.attendance_type,
        challenge_kind=result.challenge_kind,
        liveness_passed=result.liveness.passed if result.liveness else None,
        liveness_reason=result.liveness.reason if result.liveness else None,
        matched_employee_id=result.employee_id,
        match_distance=result.match_distance,
        accepted=final_accepted,
        reason=final_reason,
        processing_ms=timings.total_ms,
        metrics_json=json.dumps(metrics),
        is_trial=is_trial,
        scenario=scenario,
        variant=variant,
        lighting=lighting,
        distance_cm=distance_cm,
        subject_employee_id=subject_employee_id,
        note=note,
        is_valid_trial=result.is_valid_trial,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return attempt
