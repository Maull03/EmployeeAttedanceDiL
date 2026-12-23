"""Local workstation kiosk session activation, inspection, and revocation endpoints."""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import (
    hash_kiosk_token,
    require_admin,
    resolve_kiosk_session,
    validate_workstation_origin,
)
from app.db.models import Admin, KioskSession
from app.db.session import get_db
from app.schemas.workstation import (
    WorkScheduleOut,
    WorkstationActivateRequest,
    WorkstationRevokeRequest,
    WorkstationSessionOut,
    WorkstationStatusOut,
)
from app.services.attendance_service import to_wib_iso

router = APIRouter(prefix="/workstation", tags=["workstation"])


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _schedule_out() -> WorkScheduleOut:
    return WorkScheduleOut(
        timezone=settings.WORK_TIMEZONE,
        work_start_time=settings.WORK_START_TIME,
        work_end_time=settings.WORK_END_TIME,
    )


def _session_to_out(sess: KioskSession, now: datetime) -> WorkstationSessionOut:
    expires_utc = _as_utc(sess.expires_at)
    is_active = sess.revoked_at is None and expires_utc > now
    return WorkstationSessionOut(
        session_id=sess.session_id,
        workstation_label=sess.workstation_label,
        created_at=to_wib_iso(sess.created_at) or "",
        expires_at=to_wib_iso(sess.expires_at) or "",
        revoked_at=to_wib_iso(sess.revoked_at) if sess.revoked_at else None,
        last_used_at=to_wib_iso(sess.last_used_at) if sess.last_used_at else None,
        is_active=is_active,
    )


@router.get("/status", response_model=WorkstationStatusOut)
def workstation_status(
    request: Request,
    db: Session = Depends(get_db),
) -> WorkstationStatusOut:
    """Return non-sensitive workstation authorization state and release gate status."""
    kiosk_session: KioskSession | None = None
    try:
        kiosk_session = resolve_kiosk_session(request, db)
    except AppError:
        kiosk_session = None

    return WorkstationStatusOut(
        kiosk_authorized=kiosk_session is not None,
        session_id=kiosk_session.session_id if kiosk_session else None,
        workstation_label=kiosk_session.workstation_label if kiosk_session else None,
        expires_at=to_wib_iso(kiosk_session.expires_at) if kiosk_session else None,
        face_verification_release_approved=settings.FACE_VERIFICATION_RELEASE_APPROVED,
        work_schedule=_schedule_out(),
    )


@router.post("/activate", response_model=WorkstationSessionOut, status_code=201)
def activate_workstation(
    body: WorkstationActivateRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    admin: Admin = Depends(require_admin),
) -> WorkstationSessionOut:
    """Authorize this local browser as a limited-scope kiosk via HttpOnly cookie."""
    validate_workstation_origin(request)

    now = datetime.now(tz=timezone.utc)
    if body.replace_existing:
        active_sessions = (
            db.query(KioskSession)
            .filter(KioskSession.revoked_at.is_(None))
            .all()
        )
        for existing in active_sessions:
            existing.revoked_at = now

    raw_token = secrets.token_urlsafe(32)
    ttl_seconds = max(300, int(settings.KIOSK_SESSION_TTL_HOURS) * 3600)
    expires_at = now + timedelta(seconds=ttl_seconds)

    kiosk = KioskSession(
        session_id=str(uuid.uuid4()),
        token_hash=hash_kiosk_token(raw_token),
        workstation_label=body.workstation_label.strip(),
        issued_by_admin_id=admin.id,
        created_at=now,
        expires_at=expires_at,
    )
    db.add(kiosk)
    db.commit()
    db.refresh(kiosk)

    response.set_cookie(
        key=settings.KIOSK_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="strict",
        secure=(request.url.scheme == "https"),
        max_age=ttl_seconds,
        path="/api/v1",
    )
    return _session_to_out(kiosk, now)


@router.get("/sessions", response_model=list[WorkstationSessionOut])
def list_workstation_sessions(
    db: Session = Depends(get_db),
    _admin: Admin = Depends(require_admin),
) -> list[WorkstationSessionOut]:
    """List workstation kiosk sessions (never exposes raw session tokens)."""
    now = datetime.now(tz=timezone.utc)
    rows = db.query(KioskSession).order_by(KioskSession.created_at.desc()).limit(25).all()
    return [_session_to_out(row, now) for row in rows]


@router.post("/revoke")
def revoke_workstation(
    body: WorkstationRevokeRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    _admin: Admin = Depends(require_admin),
) -> dict:
    """Revoke one or all active workstation kiosk sessions and clear the browser cookie."""
    validate_workstation_origin(request)
    now = datetime.now(tz=timezone.utc)
    revoked_count = 0

    if body.session_id:
        sess = db.query(KioskSession).filter_by(session_id=body.session_id).first()
        if sess is None:
            raise AppError(404, "NOT_FOUND", "Sesi workstation tidak ditemukan.")
        if sess.revoked_at is None:
            sess.revoked_at = now
            revoked_count = 1
    elif body.revoke_all:
        active = db.query(KioskSession).filter(KioskSession.revoked_at.is_(None)).all()
        for sess in active:
            sess.revoked_at = now
            revoked_count += 1

    db.commit()
    response.delete_cookie(key=settings.KIOSK_COOKIE_NAME, path="/api/v1")
    return {"revoked_count": revoked_count}
