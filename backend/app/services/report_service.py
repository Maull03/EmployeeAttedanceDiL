"""Attendance history, monthly aggregation, and CSV export service."""
from __future__ import annotations

import calendar
import csv
import io
import re
from collections import defaultdict
from datetime import date, datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.db.models import AttendanceRecord, Employee
from app.services.attendance_service import to_wib_iso, today_wib

_MONTH_RE = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")


def parse_month_bounds(month: str | None) -> tuple[str, str, str]:
    """Validate 'YYYY-MM' (defaulting to current WIB month) and return (month, start, end)."""
    target = month.strip() if month and month.strip() else today_wib()[:7]
    match = _MONTH_RE.match(target)
    if not match:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            f"Format bulan tidak valid: '{month}'. Gunakan format YYYY-MM.",
        )
    year = int(match.group(1))
    mon = int(match.group(2))
    last_day = calendar.monthrange(year, mon)[1]
    return target, f"{year:04d}-{mon:02d}-01", f"{year:04d}-{mon:02d}-{last_day:02d}"


def parse_optional_iso_date(value: str | None, field_name: str) -> str | None:
    """Validate optional 'YYYY-MM-DD' date string, returning None for empty inputs."""
    if value is None or not value.strip():
        return None
    cleaned = value.strip()
    try:
        date.fromisoformat(cleaned)
    except ValueError as exc:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            f"Format tanggal {field_name} tidak valid: '{value}'. Gunakan YYYY-MM-DD.",
        ) from exc
    return cleaned


def resolve_date_range(
    *,
    month: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> tuple[str | None, str | None]:
    """Resolve effective (start_date, end_date) strings from month or explicit bounds."""
    parsed_from = parse_optional_iso_date(date_from, "date_from")
    parsed_to = parse_optional_iso_date(date_to, "date_to")

    if month is not None and month.strip():
        _, m_start, m_end = parse_month_bounds(month)
        eff_from = max(m_start, parsed_from) if parsed_from else m_start
        eff_to = min(m_end, parsed_to) if parsed_to else m_end
    else:
        eff_from = parsed_from
        eff_to = parsed_to

    if eff_from and eff_to and eff_from > eff_to:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "date_from tidak boleh lebih besar dari date_to.",
        )
    return eff_from, eff_to


def _normalize_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_duration_minutes(
    check_in_at: datetime | None,
    check_out_at: datetime | None,
) -> int | None:
    """Return whole-minute duration between check-in and check-out, or None if incomplete."""
    if check_in_at is None or check_out_at is None:
        return None
    delta_s = (_normalize_utc(check_out_at) - _normalize_utc(check_in_at)).total_seconds()
    return max(0, int(delta_s // 60))


def _query_attendance_with_employee(
    db: Session,
    *,
    date_from: str | None = None,
    date_to: str | None = None,
    employee_id: int | None = None,
    ascending: bool = False,
) -> list[tuple[AttendanceRecord, Employee]]:
    q = db.query(AttendanceRecord, Employee).join(
        Employee, AttendanceRecord.employee_id == Employee.id
    )
    if date_from is not None:
        q = q.filter(AttendanceRecord.work_date >= date_from)
    if date_to is not None:
        q = q.filter(AttendanceRecord.work_date <= date_to)
    if employee_id is not None:
        q = q.filter(AttendanceRecord.employee_id == employee_id)

    if ascending:
        q = q.order_by(AttendanceRecord.work_date.asc(), Employee.full_name.asc())
    else:
        q = q.order_by(AttendanceRecord.work_date.desc(), Employee.full_name.asc())
    return q.all()


def list_attendance_report(
    db: Session,
    *,
    month: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    employee_id: int | None = None,
) -> list[dict]:
    """Return daily attendance rows joined with employee names (no biometric fields)."""
    eff_from, eff_to = resolve_date_range(
        month=month, date_from=date_from, date_to=date_to
    )
    rows = _query_attendance_with_employee(
        db,
        date_from=eff_from,
        date_to=eff_to,
        employee_id=employee_id,
        ascending=False,
    )
    return [
        {
            "work_date": rec.work_date,
            "employee_id": emp.id,
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "check_in_at": to_wib_iso(rec.check_in_at),
            "check_out_at": to_wib_iso(rec.check_out_at),
            "check_in_status": rec.check_in_status,
            "check_out_status": rec.check_out_status,
            "duration_minutes": compute_duration_minutes(
                rec.check_in_at, rec.check_out_at
            ),
        }
        for rec, emp in rows
    ]


def get_monthly_report(db: Session, *, month: str | None = None) -> list[dict]:
    """Aggregate attendance per employee for a WIB calendar month ('YYYY-MM').

    Includes all active employees (zero totals if no attendance) plus any inactive
    employee that has stored AttendanceRecord rows in the requested month.
    """
    _, start_date, end_date = parse_month_bounds(month)

    active_employees = (
        db.query(Employee)
        .filter(Employee.is_active.is_(True))
        .all()
    )
    employees_by_id: dict[int, Employee] = {e.id: e for e in active_employees}

    month_rows = _query_attendance_with_employee(
        db, date_from=start_date, date_to=end_date, ascending=True
    )

    stats: dict[int, dict[str, int]] = defaultdict(
        lambda: {
            "days_present": 0,
            "days_with_checkout": 0,
            "total_work_minutes": 0,
            "on_time_count": 0,
            "late_count": 0,
            "early_departure_count": 0,
        }
    )
    for rec, emp in month_rows:
        employees_by_id.setdefault(emp.id, emp)
        if rec.check_in_at is not None:
            stats[emp.id]["days_present"] += 1
        if rec.check_in_status == "ON_TIME":
            stats[emp.id]["on_time_count"] += 1
        elif rec.check_in_status == "LATE":
            stats[emp.id]["late_count"] += 1
        if rec.check_out_status == "EARLY_DEPARTURE":
            stats[emp.id]["early_departure_count"] += 1
        duration = compute_duration_minutes(rec.check_in_at, rec.check_out_at)
        if duration is not None:
            stats[emp.id]["days_with_checkout"] += 1
            stats[emp.id]["total_work_minutes"] += duration

    sorted_employees = sorted(
        employees_by_id.values(), key=lambda e: (e.full_name.lower(), e.id)
    )
    return [
        {
            "employee_id": emp.id,
            "employee_code": emp.employee_code,
            "full_name": emp.full_name,
            "days_present": stats[emp.id]["days_present"],
            "days_with_checkout": stats[emp.id]["days_with_checkout"],
            "total_work_minutes": stats[emp.id]["total_work_minutes"],
            "on_time_count": stats[emp.id]["on_time_count"],
            "late_count": stats[emp.id]["late_count"],
            "early_departure_count": stats[emp.id]["early_departure_count"],
        }
        for emp in sorted_employees
    ]


def _safe_csv_cell(value: str | None) -> str:
    if value is None:
        return ""
    if value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def export_attendance_csv(
    db: Session,
    *,
    month: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    employee_id: int | None = None,
    include_classification: bool = False,
) -> tuple[str, str]:
    """Export filtered attendance records as CSV string plus suggested filename."""
    eff_from, eff_to = resolve_date_range(
        month=month, date_from=date_from, date_to=date_to
    )
    rows = _query_attendance_with_employee(
        db,
        date_from=eff_from,
        date_to=eff_to,
        employee_id=employee_id,
        ascending=True,
    )

    buf = io.StringIO()
    writer = csv.writer(buf)
    if include_classification:
        writer.writerow(
            [
                "tanggal",
                "kode",
                "nama",
                "jam_masuk",
                "status_masuk",
                "jam_pulang",
                "status_pulang",
                "durasi_menit",
            ]
        )
    else:
        writer.writerow(["tanggal", "kode", "nama", "jam_masuk", "jam_pulang", "durasi_menit"])

    for rec, emp in rows:
        duration = compute_duration_minutes(rec.check_in_at, rec.check_out_at)
        if include_classification:
            writer.writerow(
                [
                    rec.work_date,
                    _safe_csv_cell(emp.employee_code),
                    _safe_csv_cell(emp.full_name),
                    to_wib_iso(rec.check_in_at) or "",
                    rec.check_in_status or "",
                    to_wib_iso(rec.check_out_at) or "",
                    rec.check_out_status or "",
                    "" if duration is None else duration,
                ]
            )
        else:
            writer.writerow(
                [
                    rec.work_date,
                    _safe_csv_cell(emp.employee_code),
                    _safe_csv_cell(emp.full_name),
                    to_wib_iso(rec.check_in_at) or "",
                    to_wib_iso(rec.check_out_at) or "",
                    "" if duration is None else duration,
                ]
            )

    tag = month.strip() if month and month.strip() else "absensi"
    safe_tag = re.sub(r"[^0-9A-Za-z_-]", "_", tag)
    _ = settings.TIMEZONE  # Retain explicit reference to configured app timezone.
    return buf.getvalue(), f"rekap_{safe_tag}.csv"

