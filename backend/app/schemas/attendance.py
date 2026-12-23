"""Attendance challenge, verification, and today status schemas."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel

AttendanceTypeLiteral = Literal["check_in", "check_out"]
ChallengeKindLiteral = Literal["blink", "turn"]
TurnDirectionLiteral = Literal["left", "right"]
CheckInStatusLiteral = Literal["ON_TIME", "LATE"]
CheckOutStatusLiteral = Literal["ON_TIME", "EARLY_DEPARTURE"]
AttendanceClassificationLiteral = Literal["ON_TIME", "LATE", "EARLY_DEPARTURE"]

AttendanceReasonLiteral = Literal[
    "LIVENESS_FAILED",
    "FACE_NOT_REGISTERED",
    "NO_FACE",
    "MULTIPLE_FACES",
    "FACE_INCONSISTENT",
    "CHALLENGE_EXPIRED",
    "VIDEO_INVALID",
    "ALREADY_CHECKED_IN",
    "ALREADY_CHECKED_OUT",
    "NOT_CHECKED_IN",
]


class ChallengeRequest(BaseModel):
    type: AttendanceTypeLiteral
    force_kind: ChallengeKindLiteral | None = None


class ChallengeResponse(BaseModel):
    challenge_id: str
    kind: ChallengeKindLiteral
    sequence: list[TurnDirectionLiteral] | None = None
    instruction: str
    window_seconds: int
    expires_at: str


class AttendanceEmployeeOut(BaseModel):
    id: int
    full_name: str
    employee_code: str


class AttendanceRecordOut(BaseModel):
    type: AttendanceTypeLiteral
    at: str
    work_date: str
    classification: AttendanceClassificationLiteral | None = None
    check_in_status: CheckInStatusLiteral | None = None
    check_out_status: CheckOutStatusLiteral | None = None


class VerifyResponse(BaseModel):
    status: Literal["accepted", "rejected"]
    reason: AttendanceReasonLiteral | None = None
    message: str
    employee: AttendanceEmployeeOut | None = None
    attendance: AttendanceRecordOut | None = None
    debug: dict[str, Any] | None = None


class TodayAttendanceItem(BaseModel):
    employee_id: int
    full_name: str
    employee_code: str
    work_date: str
    check_in_at: str | None = None
    check_out_at: str | None = None
    check_in_status: CheckInStatusLiteral | None = None
    check_out_status: CheckOutStatusLiteral | None = None

