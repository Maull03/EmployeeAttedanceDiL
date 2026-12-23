"""Request and response schemas for local workstation kiosk authorization."""
from __future__ import annotations

from pydantic import BaseModel, Field


class WorkScheduleOut(BaseModel):
    timezone: str
    work_start_time: str
    work_end_time: str


class WorkstationActivateRequest(BaseModel):
    workstation_label: str = Field(default="Office Workstation", min_length=1, max_length=128)
    replace_existing: bool = True


class WorkstationRevokeRequest(BaseModel):
    session_id: str | None = None
    revoke_all: bool = True


class WorkstationSessionOut(BaseModel):
    session_id: str
    workstation_label: str
    created_at: str
    expires_at: str
    revoked_at: str | None = None
    last_used_at: str | None = None
    is_active: bool


class WorkstationStatusOut(BaseModel):
    kiosk_authorized: bool
    session_id: str | None = None
    workstation_label: str | None = None
    expires_at: str | None = None
    face_verification_release_approved: bool
    work_schedule: WorkScheduleOut
