"""Kiosk attendance endpoints: challenge, video verification, today summary."""
from __future__ import annotations

import logging
import threading
import time
import uuid
from collections import deque
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Header, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session
from starlette.requests import ClientDisconnect

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import decode_token, require_kiosk_auth
from app.db.models import Admin, Employee
from app.db.session import get_db
from app.schemas.attendance import (
    AttendanceEmployeeOut,
    AttendanceRecordOut,
    ChallengeRequest,
    ChallengeResponse,
    TodayAttendanceItem,
    VerifyResponse,
)
from app.services.attendance_service import (
    classify_check_in,
    classify_check_out,
    get_today_attendance_summary,
    now_utc,
    record_check_in,
    record_check_out,
    serialize_liveness_metrics,
    to_wib_iso,
    today_wib,
    write_verification_attempt,
)
from app.services.challenge import ChallengeKind
from app.services.verification import (
    PipelineTimings,
    VerificationPipeline,
    VerificationResult,
)
from app.services.video import VideoValidationError, infer_video_suffix, validate_video_upload

router = APIRouter(prefix="/attendance", tags=["attendance"])
logger = logging.getLogger(__name__)

_VALID_SCENARIOS = frozenset({"REAL", "PRINT", "SCREEN"})
_VALID_VARIANTS = frozenset({"REPEAT_1", "REPEAT_2", "4R", "A4", "PHOTO", "VIDEO"})
_SCENARIO_VARIANTS: dict[str, frozenset[str]] = {
    "REAL": frozenset({"REPEAT_1", "REPEAT_2"}),
    "PRINT": frozenset({"4R", "A4"}),
    "SCREEN": frozenset({"PHOTO", "VIDEO"}),
}
_VALID_LIGHTING = frozenset({"BRIGHT", "DIM"})
_VALID_DISTANCES = frozenset({50, 100})

_REASON_MESSAGES: dict[str, str] = {
    "LIVENESS_FAILED": "Terdeteksi wajah palsu atau gerakan tidak sesuai instruksi. Absensi ditolak.",
    "FACE_NOT_REGISTERED": "Wajah tidak terdaftar. Absensi ditolak.",
    "NO_FACE": "Wajah tidak terdeteksi. Pastikan wajah berada di dalam bingkai.",
    "MULTIPLE_FACES": "Terdeteksi lebih dari satu wajah.",
    "FACE_INCONSISTENT": "Verifikasi gagal. Silakan ulangi.",
    "CHALLENGE_EXPIRED": "Waktu habis. Silakan ulangi.",
    "VIDEO_INVALID": "Rekaman tidak valid. Silakan ulangi.",
    "ALREADY_CHECKED_IN": "Anda sudah absen masuk hari ini.",
    "ALREADY_CHECKED_OUT": "Anda sudah absen pulang hari ini.",
    "NOT_CHECKED_IN": "Anda belum absen masuk hari ini.",
}


class _IpRateLimiter:
    """Thread-safe per-IP sliding 60-second rate limiter."""

    def __init__(self, window_seconds: float = 60.0) -> None:
        self._window = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check_and_record(self, key: str, limit: int) -> bool:
        if limit <= 0:
            return True
        now = time.monotonic()
        cutoff = now - self._window
        with self._lock:
            bucket = self._hits.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            return True


def _get_rate_limiter(request: Request) -> _IpRateLimiter:
    limiter = getattr(request.app.state, "verify_rate_limiter", None)
    if limiter is None:
        limiter = _IpRateLimiter()
        request.app.state.verify_rate_limiter = limiter
    return limiter


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None


def _resolve_admin_from_header(
    authorization: str | None,
    db: Session,
    *,
    strict: bool,
) -> Admin | None:
    """Resolve Admin from Authorization header.

    When strict=True (caller requested admin-only features):
      - Missing token -> raises 403 ADMIN_REQUIRED
      - Invalid/expired token -> raises 401 TOKEN_EXPIRED / TOKEN_INVALID
    When strict=False (kiosk normal flow):
      - Returns Admin if valid, None if missing or broken (never breaks kiosk).
    """
    token = _extract_bearer(authorization)
    if not token:
        if strict:
            raise AppError(403, "ADMIN_REQUIRED", "Mode pengujian memerlukan login admin.")
        return None

    try:
        payload = decode_token(token)
        admin_id = payload.get("sub")
        if admin_id is None:
            raise AppError(401, "TOKEN_INVALID", "Sesi admin tidak valid.")
        admin = db.get(Admin, int(admin_id))
        if admin is None:
            raise AppError(401, "TOKEN_INVALID", "Sesi admin tidak valid.")
        return admin
    except AppError as exc:
        if strict:
            if exc.code == "TOKEN_EXPIRED":
                raise AppError(
                    401,
                    "TOKEN_EXPIRED",
                    "Sesi admin berakhir. Login ulang untuk Mode Pengujian.",
                ) from exc
            raise
        return None
    except (ValueError, TypeError) as exc:
        if strict:
            raise AppError(401, "TOKEN_INVALID", "Sesi admin tidak valid.") from exc
        return None


def _clean_optional_str(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped or stripped.lower() in {"undefined", "null"}:
        return None
    return stripped


def _parse_bool_flag(value: str | None) -> bool:
    cleaned = _clean_optional_str(value)
    if cleaned is None:
        return False
    low = cleaned.lower()
    if low in {"true", "1", "yes"}:
        return True
    if low in {"false", "0", "no"}:
        return False
    raise AppError(422, "VALIDATION_ERROR", f"dry_run tidak valid: {value}")


def _parse_optional_enum(
    value: str | None,
    allowed: frozenset[str],
    field_name: str,
) -> str | None:
    cleaned = _clean_optional_str(value)
    if cleaned is None:
        return None
    normalized = cleaned.upper()
    if normalized not in allowed:
        raise AppError(422, "VALIDATION_ERROR", f"{field_name} tidak valid: {cleaned}")
    return normalized


def _parse_optional_int(
    value: str | None,
    field_name: str,
    *,
    allowed: frozenset[int] | None = None,
    positive_only: bool = False,
) -> int | None:
    cleaned = _clean_optional_str(value)
    if cleaned is None:
        return None
    try:
        parsed = int(cleaned)
    except ValueError as exc:
        raise AppError(422, "VALIDATION_ERROR", f"{field_name} harus berupa angka.") from exc
    if allowed is not None and parsed not in allowed:
        raise AppError(422, "VALIDATION_ERROR", f"{field_name} tidak valid: {parsed}")
    if positive_only and parsed <= 0:
        raise AppError(422, "VALIDATION_ERROR", f"{field_name} harus > 0.")
    return parsed


def _resolve_request_id(x_request_id: str | None) -> str:
    cleaned = (x_request_id or "").strip()
    return cleaned[:64] if cleaned else uuid.uuid4().hex[:12]


def _build_debug_payload(
    result: VerificationResult,
    *,
    request_id: str | None = None,
    upload_ms: int | None = None,
) -> dict:
    payload: dict = {
        "request_id": request_id,
        "upload_ms": upload_ms,
        "timings": asdict(result.timings),
        "match_distance": result.match_distance,
        "consistency_max_dist": result.consistency_max_dist,
        "challenge_kind": result.challenge_kind,
    }
    if result.liveness is not None:
        payload["liveness"] = {
            "passed": result.liveness.passed,
            "reason": result.liveness.reason,
            "events": list(result.liveness.events),
            "metrics": serialize_liveness_metrics(result.liveness.metrics),
        }
    return payload


async def _read_bounded_upload(video: UploadFile, max_bytes: int) -> bytes:
    """Read uploaded video asynchronously in 1 MiB chunks capped at max_bytes + 1."""
    chunks: list[bytes] = []
    total = 0
    cap = max_bytes + 1
    while total < cap:
        to_read = min(1024 * 1024, cap - total)
        chunk = await video.read(to_read)
        if not chunk:
            break
        chunks.append(chunk)
        total += len(chunk)
    return b"".join(chunks)


def _save_debug_clip_if_enabled(
    raw: bytes,
    challenge_kind: str | None,
    scenario: str | None,
    *,
    suffix: str = ".mp4",
) -> None:
    if settings.APP_ENV.lower() != "dev" or not settings.SAVE_DEBUG_VIDEOS:
        return
    try:
        out_dir = Path(settings.DEBUG_VIDEO_DIR)
        out_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        kind_tag = challenge_kind or "unknown"
        scen_tag = scenario or "kiosk"
        (out_dir / f"{stamp}_{kind_tag}_{scen_tag}{suffix}").write_bytes(raw)
    except OSError as exc:
        logger.warning("Failed to save debug video clip: %s", exc)


@router.post("/challenge", response_model=ChallengeResponse)
def request_challenge(
    body: ChallengeRequest,
    request: Request,
    response: Response,
    authorization: str | None = Header(default=None),
    x_request_id: str | None = Header(default=None),
    db: Session = Depends(get_db),
    _kiosk=Depends(require_kiosk_auth),
) -> ChallengeResponse:
    """Issue a single-use active liveness challenge for kiosk attendance."""
    req_id = _resolve_request_id(x_request_id)
    response.headers["X-Request-ID"] = req_id
    # Prevent OkHttp from pooling a socket across the ~8s prepare+record gap (>5s uvicorn keep-alive)
    response.headers["Connection"] = "close"

    challenge_store = getattr(request.app.state, "challenge_store", None)
    if challenge_store is None:
        raise AppError(503, "INTERNAL_ERROR", "Layanan challenge belum siap.")

    effective_force_kind: ChallengeKind | None = None
    if body.force_kind is not None:
        # Kiosk requests without Authorization silently fall back to random challenges;
        # expired/invalid bearer tokens still fail with 401 so admin sessions refresh.
        has_bearer = _extract_bearer(authorization) is not None
        if has_bearer:
            admin = _resolve_admin_from_header(authorization, db, strict=True)
            if admin is not None:
                effective_force_kind = body.force_kind

    challenge = challenge_store.create(
        body.type,
        force_kind=effective_force_kind,
        mode=settings.CHALLENGE_MODE,
        ttl_seconds=settings.CHALLENGE_TTL_SECONDS,
        window_seconds=max(1, int(round(settings.LIVENESS_WINDOW_SECONDS))),
    )
    logger.info(
        "[req=%s] stage=challenge_issued kind=%s att_type=%s ttl=%d",
        req_id,
        challenge.kind,
        challenge.attendance_type,
        settings.CHALLENGE_TTL_SECONDS,
    )

    return ChallengeResponse(
        challenge_id=challenge.challenge_id,
        kind=challenge.kind,
        sequence=list(challenge.sequence) if challenge.sequence else None,
        instruction=challenge.instruction,
        window_seconds=challenge.window_seconds,
        expires_at=to_wib_iso(challenge.expires_at) or "",
    )


@router.post("/verify", response_model=VerifyResponse)
async def verify_attendance(
    request: Request,
    response: Response,
    challenge_id: str = Form(...),
    video: UploadFile = File(...),
    dry_run: str | None = Form(default=None),
    scenario: str | None = Form(default=None),
    variant: str | None = Form(default=None),
    lighting: str | None = Form(default=None),
    distance_cm: str | None = Form(default=None),
    subject_employee_id: str | None = Form(default=None),
    note: str | None = Form(default=None),
    authorization: str | None = Header(default=None),
    x_request_id: str | None = Header(default=None),
    db: Session = Depends(get_db),
    kiosk_session=Depends(require_kiosk_auth),
) -> VerifyResponse | Response:
    """Verify uploaded liveness clip without blocking the event loop and record attendance."""
    t_req0 = time.perf_counter()
    req_id = _resolve_request_id(x_request_id)
    response.headers["X-Request-ID"] = req_id
    response.headers["Connection"] = "close"

    logger.info(
        "[req=%s] stage=request_received challenge_id=%s content_length=%s dry_run=%s",
        req_id,
        challenge_id.strip(),
        request.headers.get("content-length"),
        dry_run,
    )

    dry_run_bool = _parse_bool_flag(dry_run)
    parsed_scenario = _parse_optional_enum(scenario, _VALID_SCENARIOS, "scenario")
    parsed_variant = _parse_optional_enum(variant, _VALID_VARIANTS, "variant")
    parsed_lighting = _parse_optional_enum(lighting, _VALID_LIGHTING, "lighting")
    parsed_distance = _parse_optional_int(
        distance_cm, "distance_cm", allowed=_VALID_DISTANCES
    )
    parsed_subject_id = _parse_optional_int(
        subject_employee_id, "subject_employee_id", positive_only=True
    )
    parsed_note = _clean_optional_str(note)

    if parsed_variant is not None:
        if parsed_scenario is None:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "scenario wajib diisi ketika variant diberikan.",
            )
        if parsed_variant not in _SCENARIO_VARIANTS[parsed_scenario]:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                f"variant {parsed_variant} tidak cocok dengan scenario {parsed_scenario}.",
            )

    if parsed_subject_id is not None and db.get(Employee, parsed_subject_id) is None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            f"Karyawan dengan ID {parsed_subject_id} tidak ditemukan.",
        )

    is_trial = any(
        val is not None
        for val in (
            parsed_scenario,
            parsed_variant,
            parsed_lighting,
            parsed_distance,
            parsed_subject_id,
            parsed_note,
        )
    )
    # Allow an admin-activated workstation kiosk session to run plain demo dry_run=true;
    # evaluation trial metadata and standalone non-session dry_run still require Admin JWT.
    requires_admin_jwt = is_trial or (dry_run_bool and kiosk_session is None)

    admin = _resolve_admin_from_header(authorization, db, strict=requires_admin_jwt)

    if not dry_run_bool and not settings.FACE_VERIFICATION_RELEASE_APPROVED:
        raise AppError(
            403,
            "RELEASE_GATE_LOCKED",
            "Absensi operasional dikunci karena verifikasi wajah belum disetujui rilis (risiko False Acceptance). Gunakan mode demo (dry_run=true).",
        )

    if admin is None:
        client_ip = request.client.host if request.client else "unknown"
        limiter = _get_rate_limiter(request)
        if not limiter.check_and_record(client_ip, settings.VERIFY_RATE_LIMIT_PER_MIN):
            raise AppError(
                429,
                "RATE_LIMITED",
                "Terlalu banyak permintaan verifikasi. Tunggu sebentar.",
            )

    challenge_store = getattr(request.app.state, "challenge_store", None)
    if challenge_store is None:
        raise AppError(503, "INTERNAL_ERROR", "Layanan challenge belum siap.")

    max_bytes = settings.MAX_VIDEO_MB * 1024 * 1024
    t_up0 = time.perf_counter()
    try:
        raw = await _read_bounded_upload(video, max_bytes)
    except ClientDisconnect:
        upload_ms = int((time.perf_counter() - t_up0) * 1000)
        logger.warning(
            "[req=%s] stage=client_disconnected phase=upload upload_ms=%d",
            req_id,
            upload_ms,
        )
        return Response(status_code=499, headers={"X-Request-ID": req_id})

    upload_ms = int((time.perf_counter() - t_up0) * 1000)
    logger.info(
        "[req=%s] stage=upload_completed upload_ms=%d size_bytes=%d filename=%s content_type=%s",
        req_id,
        upload_ms,
        len(raw),
        video.filename,
        video.content_type,
    )

    if await request.is_disconnected():
        logger.warning(
            "[req=%s] stage=client_disconnected phase=pre_inference upload_ms=%d",
            req_id,
            upload_ms,
        )
        return Response(status_code=499, headers={"X-Request-ID": req_id})

    # Reject oversized or invalid-MIME uploads before consuming the single-use challenge.
    try:
        if len(raw) > 0:
            validate_video_upload(
                video.filename,
                video.content_type,
                len(raw),
                max_video_mb=settings.MAX_VIDEO_MB,
            )
    except VideoValidationError as exc:
        if exc.status_code in (413, 415):
            logger.info(
                "[req=%s] stage=upload_rejected status=%d code=%s",
                req_id,
                exc.status_code,
                exc.code,
            )
            raise AppError(exc.status_code, exc.code, exc.detail) from exc

    pipeline = VerificationPipeline(
        detector=getattr(request.app.state, "detector", None),
        landmark_extractor=getattr(request.app.state, "landmark_extractor", None),
        recognizer=getattr(request.app.state, "recognizer", None),
        embedding_cache=getattr(request.app.state, "embedding_cache", None),
        challenge_store=challenge_store,
        settings=settings,
    )

    try:
        result = await run_in_threadpool(
            pipeline.verify_bytes,
            challenge_id=challenge_id.strip(),
            video_source=raw,
            filename=video.filename,
            content_type=video.content_type,
            size_bytes=len(raw),
            request_id=req_id,
        )
    except VideoValidationError as exc:
        if exc.status_code in (413, 415):
            raise AppError(exc.status_code, exc.code, exc.detail) from exc
        result = VerificationResult(
            accepted=False,
            reason="VIDEO_INVALID",
            is_valid_trial=False,
            timings=PipelineTimings(),
        )
    except Exception as exc:
        logger.exception(
            "[req=%s] stage=request_exception exc_type=%s",
            req_id,
            type(exc).__name__,
        )
        raise

    if await request.is_disconnected():
        logger.warning(
            "[req=%s] stage=client_disconnected phase=post_inference accepted=%s reason=%s",
            req_id,
            result.accepted,
            result.reason,
        )
        return Response(status_code=499, headers={"X-Request-ID": req_id})

    _save_debug_clip_if_enabled(
        raw,
        result.challenge_kind,
        parsed_scenario,
        suffix=infer_video_suffix(video.filename, video.content_type),
    )

    include_debug = settings.APP_ENV.lower() == "dev" or dry_run_bool
    debug_payload = (
        _build_debug_payload(result, request_id=req_id, upload_ms=upload_ms)
        if include_debug
        else None
    )

    trial_kwargs = {
        "is_trial": is_trial,
        "scenario": parsed_scenario,
        "variant": parsed_variant,
        "lighting": parsed_lighting,
        "distance_cm": parsed_distance,
        "subject_employee_id": parsed_subject_id,
        "note": parsed_note,
    }

    t_db0 = time.perf_counter()
    logger.info(
        "[req=%s] stage=attendance_db_started accepted=%s reason=%s dry_run=%s",
        req_id,
        result.accepted,
        result.reason,
        dry_run_bool,
    )

    if not result.accepted or result.employee_id is None:
        write_verification_attempt(db, result, **trial_kwargs)
        reason_code = result.reason or "FACE_INCONSISTENT"
        db_ms = int((time.perf_counter() - t_db0) * 1000)
        total_req_ms = int((time.perf_counter() - t_req0) * 1000)
        logger.info(
            "[req=%s] stage=response_sent http_status=200 status=rejected reason=%s db_ms=%d total_ms=%d",
            req_id,
            reason_code,
            db_ms,
            total_req_ms,
        )
        return VerifyResponse(
            status="rejected",
            reason=reason_code,  # type: ignore[arg-type]
            message=_REASON_MESSAGES.get(reason_code, "Verifikasi gagal. Silakan ulangi."),
            employee=None,
            attendance=None,
            debug=debug_payload,
        )

    employee = db.get(Employee, result.employee_id)
    if employee is None or not employee.is_active:
        write_verification_attempt(
            db,
            result,
            accepted_override=False,
            reason_override="FACE_NOT_REGISTERED",
            **trial_kwargs,
        )
        db_ms = int((time.perf_counter() - t_db0) * 1000)
        total_req_ms = int((time.perf_counter() - t_req0) * 1000)
        logger.info(
            "[req=%s] stage=response_sent http_status=200 status=rejected reason=FACE_NOT_REGISTERED db_ms=%d total_ms=%d",
            req_id,
            db_ms,
            total_req_ms,
        )
        return VerifyResponse(
            status="rejected",
            reason="FACE_NOT_REGISTERED",
            message=_REASON_MESSAGES["FACE_NOT_REGISTERED"],
            employee=None,
            attendance=None,
            debug=debug_payload,
        )

    att_type = result.attendance_type or "check_in"

    # Dry-run evaluation requests bypass daily attendance mutation and duplicate checks.
    if dry_run_bool:
        write_verification_attempt(db, result, **trial_kwargs)
        now = now_utc()
        preview_in_status = classify_check_in(now) if att_type == "check_in" else None
        preview_out_status = classify_check_out(now) if att_type == "check_out" else None
        preview_cls = preview_in_status or preview_out_status
        msg = (
            "Absen masuk berhasil (uji coba)"
            if att_type == "check_in"
            else "Absen pulang berhasil (uji coba)"
        )
        db_ms = int((time.perf_counter() - t_db0) * 1000)
        total_req_ms = int((time.perf_counter() - t_req0) * 1000)
        logger.info(
            "[req=%s] stage=response_sent http_status=200 status=accepted dry_run=True db_ms=%d total_ms=%d",
            req_id,
            db_ms,
            total_req_ms,
        )
        return VerifyResponse(
            status="accepted",
            reason=None,
            message=msg,
            employee=AttendanceEmployeeOut(
                id=employee.id,
                full_name=employee.full_name,
                employee_code=employee.employee_code,
            ),
            attendance=AttendanceRecordOut(
                type=att_type,
                at=to_wib_iso(now) or "",
                work_date=today_wib(),
                classification=preview_cls,
                check_in_status=preview_in_status,
                check_out_status=preview_out_status,
            ),
            debug=debug_payload,
        )

    try:
        if att_type == "check_in":
            record = record_check_in(
                db, employee.id, match_distance=result.match_distance
            )
            recorded_at = record.check_in_at
            success_msg = "Absen masuk berhasil"
        else:
            record = record_check_out(
                db, employee.id, match_distance=result.match_distance
            )
            recorded_at = record.check_out_at
            success_msg = "Absen pulang berhasil"
    except AppError as exc:
        if exc.code in ("ALREADY_CHECKED_IN", "ALREADY_CHECKED_OUT", "NOT_CHECKED_IN"):
            write_verification_attempt(
                db,
                result,
                accepted_override=False,
                reason_override=exc.code,
                **trial_kwargs,
            )
            db_ms = int((time.perf_counter() - t_db0) * 1000)
            total_req_ms = int((time.perf_counter() - t_req0) * 1000)
            logger.info(
                "[req=%s] stage=response_sent http_status=200 status=rejected reason=%s db_ms=%d total_ms=%d",
                req_id,
                exc.code,
                db_ms,
                total_req_ms,
            )
            # Suppress employee identity fields when the attendance attempt is rejected.
            return VerifyResponse(
                status="rejected",
                reason=exc.code,  # type: ignore[arg-type]
                message=exc.detail,
                employee=None,
                attendance=None,
                debug=debug_payload,
            )
        raise

    write_verification_attempt(db, result, **trial_kwargs)
    db_ms = int((time.perf_counter() - t_db0) * 1000)
    total_req_ms = int((time.perf_counter() - t_req0) * 1000)
    logger.info(
        "[req=%s] stage=response_sent http_status=200 status=accepted att_type=%s db_ms=%d total_ms=%d",
        req_id,
        att_type,
        db_ms,
        total_req_ms,
    )
    return VerifyResponse(
        status="accepted",
        reason=None,
        message=success_msg,
        employee=AttendanceEmployeeOut(
            id=employee.id,
            full_name=employee.full_name,
            employee_code=employee.employee_code,
        ),
        attendance=AttendanceRecordOut(
            type=att_type,
            at=to_wib_iso(recorded_at) or "",
            work_date=record.work_date,
            classification=(
                record.check_in_status if att_type == "check_in" else record.check_out_status
            ),  # type: ignore[arg-type]
            check_in_status=record.check_in_status,  # type: ignore[arg-type]
            check_out_status=record.check_out_status,  # type: ignore[arg-type]
        ),
        debug=debug_payload,
    )


@router.get("/today", response_model=list[TodayAttendanceItem])
def get_today_attendance(
    db: Session = Depends(get_db),
    _kiosk=Depends(require_kiosk_auth),
) -> list[TodayAttendanceItem]:
    """Return today's WIB attendance status for all active employees."""
    rows = get_today_attendance_summary(db)
    return [TodayAttendanceItem(**row) for row in rows]

