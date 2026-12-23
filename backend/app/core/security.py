"""JWT auth, bcrypt password hashing, and FastAPI dependencies."""
from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, Header, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.db.session import get_db

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

ALGORITHM = "HS256"


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def create_access_token(payload: dict) -> str:
    data = payload.copy()
    expire = datetime.now(tz=timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    data["exp"] = expire
    return jwt.encode(data, settings.JWT_SECRET, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    """Decode and verify a HS256 JWT, raising AppError on expiration or tamper."""
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise AppError(401, "TOKEN_EXPIRED", "Sesi login telah berakhir. Silakan login ulang.")
    except jwt.PyJWTError:
        raise AppError(401, "TOKEN_INVALID", "Token tidak valid.")


def require_admin(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> "Admin":  # type: ignore[name-defined]  # noqa: F821
    from app.db.models import Admin

    if not token:
        raise AppError(401, "TOKEN_INVALID", "Token tidak valid.")
    payload = decode_token(token)
    admin_id = payload.get("sub")
    if admin_id is None:
        raise AppError(401, "TOKEN_INVALID", "Token tidak valid.")
    admin = db.get(Admin, int(admin_id))
    if not admin:
        raise AppError(401, "TOKEN_INVALID", "Token tidak valid.")
    return admin


def require_device_key(x_device_key: str | None = Header(default=None)) -> None:
    """Validate the legacy kiosk X-Device-Key header.

    Returns HTTP 403 rather than 401 on mismatch because 401 clears stored admin
    JWT credentials on mobile clients sharing the interceptors.
    """
    if x_device_key != settings.DEVICE_API_KEY:
        raise AppError(
            403,
            "DEVICE_KEY_INVALID",
            "Device key salah. Periksa Pengaturan aplikasi.",
        )


def hash_kiosk_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest of an opaque workstation kiosk session token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def validate_workstation_origin(
    request: Request,
    *,
    require_custom_header_on_unsafe: bool = True,
) -> None:
    """Enforce allowed localhost origins and custom header CSRF defense on browser cookie requests."""
    origin = request.headers.get("origin")
    if origin:
        normalized = origin.strip().rstrip("/")
        if normalized not in settings.workstation_origins_list:
            raise AppError(
                403,
                "ORIGIN_FORBIDDEN",
                "Origin permintaan tidak diizinkan untuk workstation lokal.",
            )

    if require_custom_header_on_unsafe and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        client_hdr = (request.headers.get("x-workstation-client") or "").strip().lower()
        if client_hdr != "web":
            raise AppError(
                403,
                "CSRF_BLOCKED",
                "Header keamanan workstation tidak ditemukan.",
            )


def resolve_kiosk_session(request: Request, db: Session) -> "KioskSession | None":  # type: ignore[name-defined]  # noqa: F821
    """Validate an HttpOnly workstation kiosk session cookie if present."""
    from app.db.models import KioskSession

    raw_cookie = request.cookies.get(settings.KIOSK_COOKIE_NAME)
    if not raw_cookie:
        return None

    validate_workstation_origin(request)

    token_hash = hash_kiosk_token(raw_cookie)
    session = db.query(KioskSession).filter_by(token_hash=token_hash).first()
    now = datetime.now(tz=timezone.utc)
    if session is None or session.revoked_at is not None or _as_utc(session.expires_at) <= now:
        raise AppError(
            403,
            "KIOSK_SESSION_INVALID",
            "Sesi workstation kiosk berakhir atau telah dicabut. Minta Admin mengaktifkan kembali workstation.",
        )

    session.last_used_at = now
    db.commit()
    return session


def require_kiosk_auth(
    request: Request,
    x_device_key: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> "KioskSession | None":  # type: ignore[name-defined]  # noqa: F821
    """Authorize kiosk endpoints via HttpOnly workstation session or legacy X-Device-Key."""
    kiosk_session = resolve_kiosk_session(request, db)
    if kiosk_session is not None:
        return kiosk_session
    if x_device_key == settings.DEVICE_API_KEY:
        return None
    raise AppError(
        403,
        "DEVICE_KEY_INVALID",
        "Workstation belum diotorisasi atau device key salah.",
    )


def try_get_admin(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> "Admin | None":  # type: ignore[name-defined]  # noqa: F821
    """Resolve Admin when a valid bearer token is supplied, otherwise return None."""
    from app.db.models import Admin

    if not token:
        return None
    try:
        payload = decode_token(token)
        admin_id = payload.get("sub")
        if admin_id is None:
            return None
        return db.get(Admin, int(admin_id))
    except (AppError, ValueError, TypeError):
        return None
