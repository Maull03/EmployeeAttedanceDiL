"""Response schemas for daily and monthly attendance reports."""
from __future__ import annotations

from pydantic import BaseModel


class MonthlyReportItemOut(BaseModel):
    employee_id: int
    employee_code: str = ""
    full_name: str
    days_present: int
    days_with_checkout: int
    total_work_minutes: int
    on_time_count: int = 0
    late_count: int = 0
    early_departure_count: int = 0


class AttendanceReportItemOut(BaseModel):
    work_date: str
    employee_id: int
    employee_code: str = ""
    full_name: str
    check_in_at: str | None = None
    check_out_at: str | None = None
    check_in_status: str | None = None
    check_out_status: str | None = None
    duration_minutes: int | None = None

