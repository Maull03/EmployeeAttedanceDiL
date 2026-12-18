"""Kiosk attendance endpoints: challenge, video verification, today summary."""
from __future__ import annotations

import hashlib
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
from app.core.security import decode_token, require_device_key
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
from app.services.video import VideoValidationError, validate_video_upload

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
_VALID_GROUND_TRUTHS = frozenset({"GENUINE", "UNKNOWN"})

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


def _parse_bool_flag(value: str | None, field_name: str = "dry_run") -> bool:
    cleaned = _clean_optional_str(value)
    if cleaned is None:
        return False
    low = cleaned.lower()
    if low in {"true", "1", "yes"}:
        return True
    if low in {"false", "0", "no"}:
        return False
    raise AppError(422, "VALIDATION_ERROR", f"{field_name} tidak valid: {value}")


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


def _pseudonymize_employee_id(employee_id: int) -> str:
    """Derive a non-reversible alias so diagnostic logs never expose database employee IDs."""
    digest = hashlib.sha256(f"{settings.JWT_SECRET}:{employee_id}".encode("utf-8")).hexdigest()[:8]
    return f"enrolled_{digest}"


def _build_diagnostic_telemetry(
    result: VerificationResult,
    *,
    request_id: str,
    subject_alias: str | None,
    subject_employee_id: int | None,
    ground_truth: str | None,
    api_decision: str,
    api_reason: str | None,
) -> dict:
    """Assemble privacy-safe telemetry for dev reproduction without biometrics or employee PII."""
    diag = result.diagnostics or {}
    top_candidates = diag.get("top_candidates") or []
    top1_id, top1_dist = top_candidates[0] if len(top_candidates) >= 1 else (None, diag.get("top1_distance"))
    top2_id, top2_dist = top_candidates[1] if len(top_candidates) >= 2 else (None, diag.get("top2_distance"))

    resolved_alias = subject_alias
    if resolved_alias is None and subject_employee_id is not None:
        resolved_alias = _pseudonymize_employee_id(subject_employee_id)

    liveness_outcome = "not_run"
    if result.liveness is not None:
        liveness_outcome = "passed" if result.liveness.passed else "failed"

    raw_strategies = diag.get("strategy_scores")
    strategy_scores: dict | None = None
    if isinstance(raw_strategies, dict):
        strategy_scores = {}
        for name, entry in raw_strategies.items():
            t1_id = entry.get("top1_employee_id")
            t2_id = entry.get("top2_employee_id")
            strategy_scores[name] = {
                "strategy": entry.get("strategy", name),
                "best_candidate_alias": (
                    _pseudonymize_employee_id(int(t1_id)) if t1_id is not None else None
                ),
                "best_candidate_distance": entry.get("top1_distance"),
                "second_candidate_alias": (
                    _pseudonymize_employee_id(int(t2_id)) if t2_id is not None else None
                ),
                "second_candidate_distance": entry.get("top2_distance"),
                "decision_under_threshold": entry.get("decision"),
                "configured_threshold": entry.get("configured_threshold"),
            }

    return {
        "request_id": request_id,
        "subject_alias": resolved_alias,
        "ground_truth": ground_truth,
        "challenge_type": result.challenge_kind,
        "liveness_outcome": liveness_outcome,
        "liveness_reason": result.liveness.reason if result.liveness is not None else None,
        "top1_candidate_alias": _pseudonymize_employee_id(int(top1_id)) if top1_id is not None else None,
        "top1_distance": top1_dist,
        "top2_candidate_alias": _pseudonymize_employee_id(int(top2_id)) if top2_id is not None else None,
        "top2_distance": top2_dist,
        "configured_threshold": diag.get("configured_threshold", settings.FACE_MATCH_THRESHOLD),
        "embedding_dim": diag.get("embedding_dim"),
        "embedding_norm": diag.get("embedding_norm"),
        "candidate_frames": diag.get("candidate_frames"),
        "frontal_frames": diag.get("frontal_frames"),
        "selected_frame_yaws": diag.get("selected_frame_yaws"),
        "used_non_frontal_fallback": diag.get("used_non_frontal_fallback"),
        "consistency_max_dist": diag.get("consistency_max_dist", result.consistency_max_dist),
        "matcher_decision": diag.get("matcher_decision", "not_run"),
        "matcher_reason": diag.get("matcher_reason"),
        "api_decision": api_decision,
        "api_reason": api_reason,
        "preprocessing_version": diag.get("preprocessing_version"),
        "strategy_scores": strategy_scores,
    }


def _emit_telemetry_log(telemetry: dict) -> None:
    strat_summary = None
    if isinstance(telemetry.get("strategy_scores"), dict):
        strat_summary = ",".join(
            f"{k}:{v.get('best_candidate_distance')}({v.get('decision_under_threshold')})"
            for k, v in telemetry["strategy_scores"].items()
        )
    logger.info(
        "[req=%s] stage=diagnostic_telemetry gt=%s subject=%s challenge=%s liveness=%s "
        "top1_alias=%s top1_dist=%s top2_alias=%s top2_dist=%s threshold=%s "
        "frames=%s/%s fallback=%s yaws=%s consistency=%s matcher=%s api=%s reason=%s preproc=%s strategies=%s",
        telemetry["request_id"],
        telemetry["ground_truth"],
        telemetry["subject_alias"],
        telemetry["challenge_type"],
        telemetry["liveness_outcome"],
        telemetry["top1_candidate_alias"],
        telemetry["top1_distance"],
        telemetry["top2_candidate_alias"],
        telemetry["top2_distance"],
        telemetry["configured_threshold"],
        telemetry["frontal_frames"],
        telemetry["candidate_frames"],
        telemetry["used_non_frontal_fallback"],
        telemetry["selected_frame_yaws"],
        telemetry["consistency_max_dist"],
        telemetry["matcher_decision"],
        telemetry["api_decision"],
        telemetry["api_reason"],
        telemetry["preprocessing_version"],
        strat_summary,
    )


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
) -> None:
    if settings.APP_ENV.lower() != "dev" or not settings.SAVE_DEBUG_VIDEOS:
        return
    try:
        out_dir = Path(settings.DEBUG_VIDEO_DIR)
        out_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        kind_tag = challenge_kind or "unknown"
        scen_tag = scenario or "kiosk"
        (out_dir / f"{stamp}_{kind_tag}_{scen_tag}.mp4").write_bytes(raw)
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
    _device=Depends(require_device_key),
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
    diagnostic_mode: str | None = Form(default=None),
    ground_truth: str | None = Form(default=None),
    subject_alias: str | None = Form(default=None),
    authorization: str | None = Header(default=None),
    x_request_id: str | None = Header(default=None),
    db: Session = Depends(get_db),
    _device=Depends(require_device_key),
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
    diag_flag = _parse_bool_flag(diagnostic_mode, field_name="diagnostic_mode")
    parsed_ground_truth = _parse_optional_enum(
        ground_truth, _VALID_GROUND_TRUTHS, "ground_truth"
    )
    parsed_subject_alias = _clean_optional_str(subject_alias)
    is_repro = diag_flag or (parsed_ground_truth is not None) or (parsed_subject_alias is not None)

    if is_repro and not dry_run_bool:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Mode diagnostik reproduksi wajib menggunakan dry_run=true.",
        )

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

    is_trial = (not is_repro) and any(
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
    uses_admin_features = dry_run_bool or is_trial or is_repro

    # Trial metadata, dry_run, and force_kind require a verified admin session.
    admin = _resolve_admin_from_header(authorization, db, strict=uses_admin_features)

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

    capture_diagnostics = settings.APP_ENV.lower() == "dev" and (is_repro or dry_run_bool)

    try:
        result = await run_in_threadpool(
            pipeline.verify_bytes,
            challenge_id=challenge_id.strip(),
            video_source=raw,
            filename=video.filename,
            content_type=video.content_type,
            size_bytes=len(raw),
            request_id=req_id,
            collect_strategy_scores=capture_diagnostics,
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

    _save_debug_clip_if_enabled(raw, result.challenge_kind, parsed_scenario)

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

    def _prepare_attempt_extras(api_decision: str, api_reason: str | None) -> dict | None:
        extras: dict = {}
        if is_repro:
            extras["diagnostic_repro"] = True
        if capture_diagnostics:
            telemetry = _build_diagnostic_telemetry(
                result,
                request_id=req_id,
                subject_alias=parsed_subject_alias,
                subject_employee_id=parsed_subject_id,
                ground_truth=parsed_ground_truth,
                api_decision=api_decision,
                api_reason=api_reason,
            )
            _emit_telemetry_log(telemetry)
            extras["diagnostic_telemetry"] = telemetry
            if debug_payload is not None:
                debug_payload["diagnostics"] = telemetry
        return extras or None

    if not result.accepted or result.employee_id is None:
        reason_code = result.reason or "FACE_INCONSISTENT"
        extras = _prepare_attempt_extras("rejected", reason_code)
        write_verification_attempt(db, result, extra_metrics=extras, **trial_kwargs)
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
        extras = _prepare_attempt_extras("rejected", "FACE_NOT_REGISTERED")
        write_verification_attempt(
            db,
            result,
            accepted_override=False,
            reason_override="FACE_NOT_REGISTERED",
            extra_metrics=extras,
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
        extras = _prepare_attempt_extras("accepted", None)
        write_verification_attempt(db, result, extra_metrics=extras, **trial_kwargs)
        now = now_utc()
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
        ),
        debug=debug_payload,
    )


@router.get("/today", response_model=list[TodayAttendanceItem])
def get_today_attendance(
    db: Session = Depends(get_db),
    _device=Depends(require_device_key),
) -> list[TodayAttendanceItem]:
    """Return today's WIB attendance status for all active employees."""
    rows = get_today_attendance_summary(db)
    return [TodayAttendanceItem(**row) for row in rows]

