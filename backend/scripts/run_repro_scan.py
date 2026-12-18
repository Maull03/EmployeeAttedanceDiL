"""Isolated Phase FA-2 diagnostic CLI harness for submitting a labeled video clip."""
from __future__ import annotations

import argparse
import getpass
import json
import sys
import time
import uuid
from contextlib import nullcontext
from pathlib import Path
from typing import Any

import httpx

PROJECT_ROOT = Path(__file__).resolve().parent.parent
_TURN_DIRECTION_MAP = {
    "left_right": ("left", "right"),
    "right_left": ("right", "left"),
}


def _default_device_key() -> str:
    if str(PROJECT_ROOT) not in sys.path:
        sys.path.insert(0, str(PROJECT_ROOT))
    from app.core.config import settings

    return settings.DEVICE_API_KEY


def run_repro_scan(
    *,
    base_url: str,
    device_key: str,
    username: str,
    password: str,
    video_path: Path,
    ground_truth: str,
    subject_alias: str,
    attendance_type: str = "check_in",
    force_kind: str | None = None,
    turn_direction: str | None = None,
    max_turn_poll_attempts: int = 16,
    subject_employee_id: int | None = None,
    note: str = "repro_fa2",
    verify_isolation: bool = True,
    timeout_s: float = 60.0,
    http_client: Any = None,
) -> dict:
    """Authenticate as admin, request challenge, upload MP4 in diagnostic mode, return summary."""
    if not video_path.exists():
        raise FileNotFoundError(f"Video file not found: {video_path}")
    if turn_direction is not None:
        if force_kind != "turn":
            raise ValueError("--turn-direction requires --force-kind turn.")
        if turn_direction not in _TURN_DIRECTION_MAP:
            raise ValueError(f"Invalid turn_direction: {turn_direction}")

    api = base_url.rstrip("/")
    req_id = f"repro-{uuid.uuid4().hex[:10]}"

    ctx = nullcontext(http_client) if http_client is not None else httpx.Client(timeout=timeout_s)
    with ctx as client:
        login_resp = client.post(
            f"{api}/auth/login",
            json={"username": username, "password": password},
        )
        if login_resp.status_code != 200:
            raise RuntimeError(f"Admin login failed ({login_resp.status_code}): {login_resp.text}")
        token = login_resp.json()["access_token"]

        auth_headers = {
            "X-Device-Key": device_key,
            "Authorization": f"Bearer {token}",
            "X-Request-ID": req_id,
            "Connection": "close",
        }

        challenge_payload: dict = {"type": attendance_type}
        if force_kind:
            challenge_payload["force_kind"] = force_kind

        expected_seq = _TURN_DIRECTION_MAP.get(turn_direction) if turn_direction else None
        challenge: dict | None = None
        challenge_attempts = 0
        max_attempts = max(1, max_turn_poll_attempts) if expected_seq else 1
        t_chal0 = time.perf_counter()
        for attempt_idx in range(1, max_attempts + 1):
            challenge_attempts = attempt_idx
            chal_resp = client.post(
                f"{api}/attendance/challenge",
                headers=auth_headers,
                json=challenge_payload,
            )
            if chal_resp.status_code != 200:
                raise RuntimeError(
                    f"Challenge request failed ({chal_resp.status_code}): {chal_resp.text}"
                )
            candidate = chal_resp.json()
            if expected_seq is None or tuple(candidate.get("sequence") or ()) == expected_seq:
                challenge = candidate
                t_chal_selected = time.perf_counter()
                break
        else:
            t_chal_selected = t_chal0

        if challenge is None:
            raise RuntimeError(
                f"Failed to obtain turn sequence {expected_seq} within {max_attempts} challenge requests."
            )

        form_data: dict[str, str] = {
            "challenge_id": challenge["challenge_id"],
            "dry_run": "true",
            "diagnostic_mode": "true",
            "ground_truth": ground_truth.upper(),
            "subject_alias": subject_alias,
            "note": note,
        }
        if subject_employee_id is not None:
            form_data["subject_employee_id"] = str(subject_employee_id)

        upload_elapsed_after_challenge_s = round(time.perf_counter() - t_chal_selected, 3)
        with video_path.open("rb") as fh:
            verify_resp = client.post(
                f"{api}/attendance/verify",
                headers=auth_headers,
                data=form_data,
                files={"video": (video_path.name, fh, "video/mp4")},
            )
        if verify_resp.status_code != 200:
            raise RuntimeError(
                f"Verify request failed ({verify_resp.status_code}): {verify_resp.text}"
            )
        body = verify_resp.json()

        isolation: dict | None = None
        if verify_isolation:
            trials_resp = client.get(
                f"{api}/evaluation/trials",
                headers={"Authorization": f"Bearer {token}"},
            )
            summary_resp = client.get(
                f"{api}/evaluation/summary",
                headers={"Authorization": f"Bearer {token}"},
            )
            if trials_resp.status_code == 200 and summary_resp.status_code == 200:
                overall = summary_resp.json().get("breakdown", {}).get("overall", {})
                isolation = {
                    "official_trials_count": len(trials_resp.json()),
                    "official_valid_trials": overall.get("total_valid_trials"),
                }

    return {
        "request_id": req_id,
        "challenge_kind": challenge["kind"],
        "challenge_sequence": challenge.get("sequence"),
        "challenge_instruction": challenge.get("instruction"),
        "challenge_expires_at": challenge.get("expires_at"),
        "challenge_attempts": challenge_attempts,
        "upload_elapsed_after_challenge_s": upload_elapsed_after_challenge_s,
        "submission_mode": "prerecorded_file_submission",
        "status": body.get("status"),
        "reason": body.get("reason"),
        "diagnostics": (body.get("debug") or {}).get("diagnostics"),
        "isolation": isolation,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Submit an isolated Phase FA-2 diagnostic scan without modifying production UI."
    )
    parser.add_argument("--base-url", default="http://127.0.0.1:8000/api/v1")
    parser.add_argument("--device-key", default=None)
    parser.add_argument("--username", required=True)
    parser.add_argument("--password", default=None)
    parser.add_argument("--video", type=Path, required=True)
    parser.add_argument("--ground-truth", choices=["GENUINE", "UNKNOWN"], required=True)
    parser.add_argument("--subject-alias", required=True)
    parser.add_argument("--attendance-type", choices=["check_in", "check_out"], default="check_in")
    parser.add_argument("--force-kind", choices=["blink", "turn"], default=None)
    parser.add_argument(
        "--turn-direction",
        choices=["left_right", "right_left"],
        default=None,
        help="Deterministic turn direction when --force-kind turn is used (dev harness only).",
    )
    parser.add_argument("--subject-employee-id", type=int, default=None)
    parser.add_argument("--note", default="repro_fa2")
    parser.add_argument("--no-verify-isolation", action="store_true")
    args = parser.parse_args()

    device_key = args.device_key or _default_device_key()
    password = args.password or getpass.getpass("Reproduction admin password: ")

    output = run_repro_scan(
        base_url=args.base_url,
        device_key=device_key,
        username=args.username,
        password=password,
        video_path=args.video,
        ground_truth=args.ground_truth,
        subject_alias=args.subject_alias,
        attendance_type=args.attendance_type,
        force_kind=args.force_kind,
        turn_direction=args.turn_direction,
        subject_employee_id=args.subject_employee_id,
        note=args.note,
        verify_isolation=not args.no_verify_isolation,
    )
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
