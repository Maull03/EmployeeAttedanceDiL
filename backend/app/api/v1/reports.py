"""Admin attendance report and CSV export endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.security import require_admin
from app.db.session import get_db
from app.schemas.reports import AttendanceReportItemOut, MonthlyReportItemOut
from app.services.report_service import (
    export_attendance_csv,
    get_monthly_report,
    list_attendance_report,
)

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/attendance", response_model=list[AttendanceReportItemOut])
def read_attendance_report(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    employee_id: int | None = Query(default=None, ge=1),
    month: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> list[AttendanceReportItemOut]:
    """Return daily attendance records filtered by date range, month, or employee."""
    rows = list_attendance_report(
        db,
        month=month,
        date_from=date_from,
        date_to=date_to,
        employee_id=employee_id,
    )
    return [AttendanceReportItemOut(**row) for row in rows]


@router.get("/monthly", response_model=list[MonthlyReportItemOut])
def read_monthly_report(
    month: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> list[MonthlyReportItemOut]:
    """Return monthly attendance totals per employee for 'YYYY-MM' (WIB)."""
    rows = get_monthly_report(db, month=month)
    return [MonthlyReportItemOut(**row) for row in rows]


@router.get("/export.csv")
def export_reports_csv(
    month: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    employee_id: int | None = Query(default=None, ge=1),
    include_classification: bool = Query(default=False),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> Response:
    """Download filtered attendance records as UTF-8 CSV."""
    csv_body, filename = export_attendance_csv(
        db,
        month=month,
        date_from=date_from,
        date_to=date_to,
        employee_id=employee_id,
        include_classification=include_classification,
    )
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

