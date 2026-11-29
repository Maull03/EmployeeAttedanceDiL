"""Admin evaluation endpoints for FAR/FRR/ARR/EER metrics, trials list, delete, and CSV export."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import require_admin
from app.db.session import get_db
from app.schemas.evaluation import EvaluationSummaryOut, EvaluationTrialOut
from app.services.evaluation_service import (
    LIGHTINGS,
    SCENARIOS,
    compute_summary,
    delete_trial,
    export_trials_csv,
    list_trials,
)

router = APIRouter(prefix="/evaluation", tags=["evaluation"])


@router.get("/trials", response_model=list[EvaluationTrialOut])
def get_evaluation_trials(
    scenario: str | None = Query(default=None),
    subject_employee_id: int | None = Query(default=None, ge=1),
    lighting: str | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    include_invalid: bool = Query(default=True),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> list[EvaluationTrialOut]:
    """List recorded evaluation trials with optional filters and pagination."""
    norm_scenario: str | None = None
    if scenario is not None and scenario.strip():
        norm_scenario = scenario.strip().upper()
        if norm_scenario not in SCENARIOS:
            raise AppError(422, "VALIDATION_ERROR", f"scenario tidak valid: {scenario}")

    norm_lighting: str | None = None
    if lighting is not None and lighting.strip():
        norm_lighting = lighting.strip().upper()
        if norm_lighting not in LIGHTINGS:
            raise AppError(422, "VALIDATION_ERROR", f"lighting tidak valid: {lighting}")

    rows = list_trials(
        db,
        scenario=norm_scenario,
        subject_employee_id=subject_employee_id,
        lighting=norm_lighting,
        date_from=date_from,
        date_to=date_to,
        include_invalid=include_invalid,
        limit=limit,
        offset=offset,
    )
    return [EvaluationTrialOut(**row) for row in rows]


@router.delete("/trials/{trial_id}")
def delete_evaluation_trial(
    trial_id: int,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> dict:
    """Delete an explicitly selected evaluation trial by ID."""
    delete_trial(db, trial_id)
    return {"deleted": True, "id": trial_id}


@router.get("/summary", response_model=EvaluationSummaryOut)
def get_evaluation_summary(
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> EvaluationSummaryOut:
    """Return FAR, FRR, Attack Rejection Rate, Accuracy, EER, and matrix completeness."""
    summary = compute_summary(db)
    return EvaluationSummaryOut(**summary)


@router.get("/export.csv")
def get_evaluation_export_csv(
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
) -> Response:
    """Download all recorded evaluation trials with metrics as UTF-8 CSV."""
    csv_body = export_trials_csv(db)
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="evaluasi.csv"'},
    )

