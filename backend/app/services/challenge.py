"""Active liveness challenge generator and single-use in-memory store.

LIMITATIONS:
- Challenges are kept in process memory, so they are lost on server restart.
- Requires running Uvicorn with a single worker (`--workers 1`); multi-worker deployments
  would need a shared store (e.g., Redis or database table).
"""
from __future__ import annotations

import secrets
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable, Literal

AttendanceType = Literal["check_in", "check_out"]
ChallengeKind = Literal["blink", "turn"]
TurnSequence = tuple[Literal["left", "right"], Literal["left", "right"]]

_TURN_SEQUENCES: tuple[TurnSequence, TurnSequence] = (
    ("left", "right"),
    ("right", "left"),
)

_INSTRUCTIONS: dict[str, str] = {
    "blink": "Silakan berkedip",
    "left_right": "Tolehkan kepala ke kiri, lalu ke kanan",
    "right_left": "Tolehkan kepala ke kanan, lalu ke kiri",
}


@dataclass
class Challenge:
    """Issued challenge metadata with TTL and single-use consumption tracking."""

    challenge_id: str
    attendance_type: AttendanceType
    kind: ChallengeKind
    sequence: TurnSequence | None
    instruction: str
    window_seconds: int
    created_at: datetime
    expires_at: datetime
    used: bool = False


class ChallengeStore:
    """Thread-safe in-memory challenge registry with TTL expiry and replay protection."""

    def __init__(self, now_fn: Callable[[], datetime] | None = None) -> None:
        self._challenges: dict[str, Challenge] = {}
        self._lock = threading.Lock()
        self._now_fn = now_fn or (lambda: datetime.now(tz=timezone.utc))

    def _prune_expired_locked(self, now: datetime) -> None:
        expired_ids = [
            cid
            for cid, ch in self._challenges.items()
            if ch.used or ch.expires_at <= now
        ]
        for cid in expired_ids:
            del self._challenges[cid]

    def create(
        self,
        attendance_type: AttendanceType,
        *,
        force_kind: ChallengeKind | None = None,
        mode: str = "random",
        ttl_seconds: int = 30,
        window_seconds: int = 5,
    ) -> Challenge:
        """Create and store a new single-use challenge."""
        if force_kind in ("blink", "turn"):
            kind: ChallengeKind = force_kind
        elif mode in ("blink", "turn"):
            kind = mode  # type: ignore[assignment]
        else:
            kind = secrets.choice(("blink", "turn"))

        if kind == "blink":
            sequence: TurnSequence | None = None
            instruction = _INSTRUCTIONS["blink"]
        else:
            sequence = secrets.choice(_TURN_SEQUENCES)
            key = f"{sequence[0]}_{sequence[1]}"
            instruction = _INSTRUCTIONS[key]

        now = self._now_fn()
        challenge = Challenge(
            challenge_id=str(uuid.uuid4()),
            attendance_type=attendance_type,
            kind=kind,
            sequence=sequence,
            instruction=instruction,
            window_seconds=int(window_seconds),
            created_at=now,
            expires_at=now + timedelta(seconds=ttl_seconds),
        )

        with self._lock:
            self._prune_expired_locked(now)
            self._challenges[challenge.challenge_id] = challenge

        return challenge

    def consume(self, challenge_id: str) -> Challenge | None:
        """Atomically validate and mark a challenge as used.

        Returns the Challenge if valid, or None if unknown, expired, or replayed.
        """
        if not challenge_id:
            return None

        now = self._now_fn()
        with self._lock:
            challenge = self._challenges.get(challenge_id)
            if challenge is None:
                return None
            if challenge.used or challenge.expires_at <= now:
                self._challenges.pop(challenge_id, None)
                return None

            challenge.used = True
            self._challenges.pop(challenge_id, None)
            return challenge

    @property
    def active_count(self) -> int:
        now = self._now_fn()
        with self._lock:
            self._prune_expired_locked(now)
            return len(self._challenges)

