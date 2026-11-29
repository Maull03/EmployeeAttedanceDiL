"""Attendance & monthly report schemas matching frontend/src/api/types.ts."""
from __future__ import annotations

from pydantic import BaseModel


class MonthlyReportItemOut(BaseModel):
    employee_id: int
    full_name: str
    days_present: int
    days_with_checkout: int
    total_work_minutes: int


class AttendanceReportItemOut(BaseModel):
    work_date: str
    employee_id: int
    full_name: str
    check_in_at: str | None = None
    check_out_at: str | None = None
    duration_minutes: int | None = None

