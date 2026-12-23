"""Unit and API integration tests for Phase 3B attendance reports and CSV export."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.models import AttendanceRecord, Employee, VerificationAttempt
from app.services.attendance_service import record_check_in, record_check_out
from app.services.report_service import (
    compute_duration_minutes,
    get_monthly_report,
    list_attendance_report,
    parse_month_bounds,
)
from tests.conftest import TestSessionLocal


def _seed_employee(code: str, name: str, *, active: bool = True) -> int:
    db = TestSessionLocal()
    try:
        emp = Employee(employee_code=code, full_name=name, is_active=active)
        db.add(emp)
        db.commit()
        db.refresh(emp)
        return emp.id
    finally:
        db.close()


def _seed_attendance(
    employee_id: int,
    work_date: str,
    check_in_utc: datetime | None,
    check_out_utc: datetime | None = None,
) -> None:
    db = TestSessionLocal()
    try:
        db.add(
            AttendanceRecord(
                employee_id=employee_id,
                work_date=work_date,
                check_in_at=check_in_utc,
                check_out_at=check_out_utc,
                check_in_distance=0.35 if check_in_utc else None,
                check_out_distance=0.41 if check_out_utc else None,
            )
        )
        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Unit tests: report_service.py
# ---------------------------------------------------------------------------


def test_unit_duration_and_month_bounds():
    assert parse_month_bounds("2026-02") == ("2026-02", "2026-02-01", "2026-02-28")
    assert parse_month_bounds("2024-02") == ("2024-02", "2024-02-01", "2024-02-29")

    t_in = datetime(2026, 11, 10, 1, 0, 0, tzinfo=timezone.utc)   # 08:00 WIB
    t_out = datetime(2026, 11, 10, 9, 45, 30, tzinfo=timezone.utc)  # 16:45:30 WIB
    assert compute_duration_minutes(t_in, t_out) == 525
    assert compute_duration_minutes(t_in, None) is None
    assert compute_duration_minutes(None, t_out) is None
    # Naive datetime (as returned by SQLite) still computes accurately
    assert compute_duration_minutes(t_in.replace(tzinfo=None), t_out.replace(tzinfo=None)) == 525


def test_unit_wib_utc_boundary_grouping(client: TestClient):
    emp_id = _seed_employee("K001", "Budi Santoso")
    db = TestSessionLocal()
    try:
        # 2026-11-30 16:30 UTC == 2026-11-30 23:30 WIB -> work_date 2026-11-30 (Nov)
        record_check_in(db, emp_id, at=datetime(2026, 11, 30, 16, 30, tzinfo=timezone.utc))
        # 2026-11-30 17:15 UTC == 2026-12-01 00:15 WIB -> work_date 2026-12-01 (Dec)
        record_check_in(db, emp_id, at=datetime(2026, 11, 30, 17, 15, tzinfo=timezone.utc))
        record_check_out(db, emp_id, at=datetime(2026, 12, 1, 2, 15, tzinfo=timezone.utc))

        nov = get_monthly_report(db, month="2026-11")
        dec = get_monthly_report(db, month="2026-12")
        assert nov[0]["days_present"] == 1
        assert nov[0]["days_with_checkout"] == 0
        assert nov[0]["total_work_minutes"] == 0

        assert dec[0]["days_present"] == 1
        assert dec[0]["days_with_checkout"] == 1
        assert dec[0]["total_work_minutes"] == 540  # 9 hours

        nov_daily = list_attendance_report(
            db, date_from="2026-11-01", date_to="2026-11-30", employee_id=emp_id
        )
        assert len(nov_daily) == 1
        assert nov_daily[0]["work_date"] == "2026-11-30"
        assert nov_daily[0]["check_in_at"].endswith("+07:00")
    finally:
        db.close()


# ---------------------------------------------------------------------------
# API tests: Authorization & Validation
# ---------------------------------------------------------------------------


def test_reports_require_admin_auth(client: TestClient):
    headers_only_device = {"X-Device-Key": settings.DEVICE_API_KEY}
    for url in (
        "/api/v1/reports/attendance",
        "/api/v1/reports/monthly?month=2026-11",
        "/api/v1/reports/export.csv?month=2026-11",
    ):
        r_no_auth = client.get(url)
        assert r_no_auth.status_code == 401
        r_dev_only = client.get(url, headers=headers_only_device)
        assert r_dev_only.status_code == 401
        r_bad_jwt = client.get(url, headers={"Authorization": "Bearer invalid.jwt"})
        assert r_bad_jwt.status_code == 401


def test_reports_invalid_month_and_date_params(client: TestClient, auth_headers: dict):
    for bad_month in ("2026-13", "2026-00", "11-2026", "abc"):
        r = client.get(f"/api/v1/reports/monthly?month={bad_month}", headers=auth_headers)
        assert r.status_code == 422
        assert r.json()["code"] == "VALIDATION_ERROR"
        assert isinstance(r.json()["detail"], str)

        r_csv = client.get(
            f"/api/v1/reports/export.csv?month={bad_month}", headers=auth_headers
        )
        assert r_csv.status_code == 422

    r_bad_date = client.get(
        "/api/v1/reports/attendance?date_from=2026-99-99", headers=auth_headers
    )
    assert r_bad_date.status_code == 422

    r_swapped = client.get(
        "/api/v1/reports/attendance?date_from=2026-11-20&date_to=2026-11-10",
        headers=auth_headers,
    )
    assert r_swapped.status_code == 422


# ---------------------------------------------------------------------------
# API tests: Monthly Aggregation, Daily Detail, VerificationAttempt Isolation
# ---------------------------------------------------------------------------


def test_monthly_and_daily_reports_multiple_employees_and_missing_checkout(
    client: TestClient, auth_headers: dict
):
    emp_a = _seed_employee("K001", "Andi Pratama", active=True)
    emp_b = _seed_employee("K002", "Bela Sari", active=True)
    emp_c = _seed_employee("K003", "Candra Nonaktif", active=False)

    # Employee A: 2 days in 2026-11 (1 complete 480m, 1 missing checkout) + 1 day in 2026-10
    _seed_attendance(
        emp_a,
        "2026-11-05",
        datetime(2026, 11, 5, 1, 0, tzinfo=timezone.utc),
        datetime(2026, 11, 5, 9, 0, tzinfo=timezone.utc),
    )
    _seed_attendance(
        emp_a,
        "2026-11-06",
        datetime(2026, 11, 6, 1, 15, tzinfo=timezone.utc),
        None,
    )
    _seed_attendance(
        emp_a,
        "2026-10-20",
        datetime(2026, 10, 20, 1, 0, tzinfo=timezone.utc),
        datetime(2026, 10, 20, 10, 0, tzinfo=timezone.utc),
    )

    # Employee B: 0 records in 2026-11 (still listed with zeros!)
    # Employee C: inactive with 0 records (excluded)

    # Add a dry-run trial VerificationAttempt for emp_b in 2026-11 -> MUST NOT count!
    db = TestSessionLocal()
    try:
        db.add(
            VerificationAttempt(
                created_at=datetime(2026, 11, 10, 2, 0, tzinfo=timezone.utc),
                attendance_type="check_in",
                matched_employee_id=emp_b,
                accepted=True,
                is_trial=True,
                scenario="REAL",
            )
        )
        db.commit()
    finally:
        db.close()

    # Monthly 2026-11
    r_month = client.get("/api/v1/reports/monthly?month=2026-11", headers=auth_headers)
    assert r_month.status_code == 200
    items = r_month.json()
    assert len(items) == 2
    assert items[0] == {
        "employee_id": emp_a,
        "employee_code": "K001",
        "full_name": "Andi Pratama",
        "days_present": 2,
        "days_with_checkout": 1,
        "total_work_minutes": 480,
        "on_time_count": 0,
        "late_count": 0,
        "early_departure_count": 0,
    }
    assert items[1] == {
        "employee_id": emp_b,
        "employee_code": "K002",
        "full_name": "Bela Sari",
        "days_present": 0,
        "days_with_checkout": 0,
        "total_work_minutes": 0,
        "on_time_count": 0,
        "late_count": 0,
        "early_departure_count": 0,
    }

    # Empty period with no attendance -> active employees all zero, daily report []
    r_empty_daily = client.get(
        "/api/v1/reports/attendance?date_from=2025-01-01&date_to=2025-01-31",
        headers=auth_headers,
    )
    assert r_empty_daily.status_code == 200
    assert r_empty_daily.json() == []

    # Daily detail for emp_a in 2026-11 (same query shape FE modal uses)
    r_daily = client.get(
        f"/api/v1/reports/attendance?employee_id={emp_a}&date_from=2026-11-01&date_to=2026-11-30",
        headers=auth_headers,
    )
    assert r_daily.status_code == 200
    daily = r_daily.json()
    assert len(daily) == 2
    # Ordered newest first
    assert daily[0]["work_date"] == "2026-11-06"
    assert daily[0]["check_out_at"] is None
    assert daily[0]["duration_minutes"] is None
    assert daily[1]["work_date"] == "2026-11-05"
    assert daily[1]["duration_minutes"] == 480
    assert daily[1]["check_in_at"].endswith("+07:00")
    assert daily[1]["check_out_at"].endswith("+07:00")
    # Ensure no biometric distance fields leak
    assert "check_in_distance" not in daily[1]
    assert "check_out_distance" not in daily[1]

    # Inactive employee with historical attendance still shows in that month
    _seed_attendance(
        emp_c,
        "2026-11-08",
        datetime(2026, 11, 8, 1, 0, tzinfo=timezone.utc),
        datetime(2026, 11, 8, 5, 0, tzinfo=timezone.utc),
    )
    r_with_hist = client.get("/api/v1/reports/monthly?month=2026-11", headers=auth_headers)
    assert len(r_with_hist.json()) == 3
    by_id = {row["employee_id"]: row for row in r_with_hist.json()}
    assert by_id[emp_c]["total_work_minutes"] == 240

    # Verify DB untouched (attendance count remains 4)
    db = TestSessionLocal()
    try:
        assert db.query(AttendanceRecord).count() == 4
    finally:
        db.close()


def test_empty_database_monthly_and_csv(client: TestClient, auth_headers: dict):
    r_month = client.get("/api/v1/reports/monthly?month=2026-11", headers=auth_headers)
    assert r_month.status_code == 200
    assert r_month.json() == []

    r_csv = client.get("/api/v1/reports/export.csv?month=2026-11", headers=auth_headers)
    assert r_csv.status_code == 200
    assert r_csv.headers["content-type"].startswith("text/csv")
    assert "rekap_2026-11.csv" in r_csv.headers.get("content-disposition", "")
    lines = r_csv.text.strip().splitlines()
    assert lines == ["tanggal,kode,nama,jam_masuk,jam_pulang,durasi_menit"]


# ---------------------------------------------------------------------------
# API tests: CSV Export Correctness, Filtering & Formula Injection Safety
# ---------------------------------------------------------------------------


def test_csv_export_filters_matches_report_and_escapes_formulas(
    client: TestClient, auth_headers: dict
):
    emp_formula = _seed_employee("=CMD1", "@Evil Name")
    emp_normal = _seed_employee("K002", "Siti Normal")

    _seed_attendance(
        emp_formula,
        "2026-11-12",
        datetime(2026, 11, 12, 1, 0, tzinfo=timezone.utc),
        datetime(2026, 11, 12, 9, 30, tzinfo=timezone.utc),
    )
    _seed_attendance(
        emp_normal,
        "2026-11-12",
        datetime(2026, 11, 12, 2, 0, tzinfo=timezone.utc),
        None,
    )
    _seed_attendance(
        emp_normal,
        "2026-12-01",
        datetime(2026, 12, 1, 1, 0, tzinfo=timezone.utc),
        datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc),
    )

    # Monthly CSV for 2026-11 must exclude 2026-12 and match API query
    r_csv = client.get("/api/v1/reports/export.csv?month=2026-11", headers=auth_headers)
    assert r_csv.status_code == 200
    rows = list(csv.DictReader(io.StringIO(r_csv.text)))
    assert len(rows) == 2

    by_code = {r["kode"]: r for r in rows}
    assert "'=CMD1" in by_code
    formula_row = by_code["'=CMD1"]
    assert formula_row["nama"] == "'@Evil Name"
    assert formula_row["tanggal"] == "2026-11-12"
    assert formula_row["jam_masuk"].endswith("+07:00")
    assert formula_row["jam_pulang"].endswith("+07:00")
    assert formula_row["durasi_menit"] == "510"

    normal_row = by_code["K002"]
    assert normal_row["jam_pulang"] == ""
    assert normal_row["durasi_menit"] == ""

    # Filtered CSV by employee_id matches attendance report query count
    r_emp_csv = client.get(
        f"/api/v1/reports/export.csv?month=2026-11&employee_id={emp_normal}",
        headers=auth_headers,
    )
    r_emp_api = client.get(
        f"/api/v1/reports/attendance?month=2026-11&employee_id={emp_normal}",
        headers=auth_headers,
    )
    csv_rows = list(csv.DictReader(io.StringIO(r_emp_csv.text)))
    assert len(csv_rows) == len(r_emp_api.json()) == 1


def test_openapi_includes_report_routes_and_existing_modules_intact(client: TestClient):
    paths = client.get("/openapi.json").json()["paths"]
    assert "/api/v1/reports/attendance" in paths
    assert "/api/v1/reports/monthly" in paths
    assert "/api/v1/reports/export.csv" in paths
    assert "/api/v1/attendance/challenge" in paths
    assert "/api/v1/attendance/verify" in paths
    assert "/api/v1/attendance/today" in paths
    assert "/api/v1/evaluation/trials" in paths
    assert "/api/v1/evaluation/summary" in paths
    assert "/api/v1/evaluation/export.csv" in paths

