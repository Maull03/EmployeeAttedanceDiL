"""Request and response schemas for evaluation trials and biometric metrics."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel

ScenarioLiteral = Literal["REAL", "PRINT", "SCREEN"]
VariantLiteral = Literal["REPEAT_1", "REPEAT_2", "4R", "A4", "PHOTO", "VIDEO"]
LightingLiteral = Literal["BRIGHT", "DIM"]


class EvaluationTrialOut(BaseModel):
    id: int
    scenario: ScenarioLiteral | None = None
    variant: VariantLiteral | None = None
    lighting: LightingLiteral | None = None
    distance_cm: int | None = None
    subject_employee_id: int | None = None
    note: str | None = None
    status: Literal["accepted", "rejected"]
    reason: str | None = None
    created_at: str
    challenge_kind: str | None = None
    match_distance: float | None = None
    matched_employee_id: int | None = None
    liveness_passed: bool | None = None
    processing_ms: int | None = None
    is_valid_trial: bool = True
    metrics: dict[str, Any] | None = None


class ScenarioSummaryOut(BaseModel):
    total: int
    accepted: int
    rejected: int
    far_percent: float
    frr_percent: float
    attack_rejection_rate_percent: float
    liveness_rejected: int
    identity_rejected: int
    misidentified: int
    other_rejected: int
    technical_excluded: int
    accuracy_percent: float


class ScenariosMapOut(BaseModel):
    REAL: ScenarioSummaryOut
    PRINT: ScenarioSummaryOut
    SCREEN: ScenarioSummaryOut


class EvaluationSummaryOut(BaseModel):
    target_per_scenario: int
    scenarios: ScenariosMapOut
    breakdown: dict[str, Any]

