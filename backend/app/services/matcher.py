"""Face embedding consistency check and Euclidean identity matching."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import numpy as np

from app.services.embedding_cache import EmbeddingCache


@dataclass(frozen=True)
class MatchOutcome:
    """Result of cross-frame consistency check and identity matching."""

    matched: bool
    reason: Literal["FACE_INCONSISTENT", "FACE_NOT_REGISTERED"] | None
    employee_id: int | None
    distance: float | None
    consistency_max_dist: float | None = None


def check_embedding_consistency(
    embeddings: list[np.ndarray],
    max_pairwise_dist: float,
) -> tuple[bool, float]:
    """Verify selected frontal embeddings belong to the same face across frames."""
    if not embeddings:
        return False, float("inf")
    if len(embeddings) == 1:
        return True, 0.0

    max_dist = 0.0
    for i in range(len(embeddings)):
        for j in range(i + 1, len(embeddings)):
            dist = float(np.linalg.norm(embeddings[i] - embeddings[j]))
            if dist > max_dist:
                max_dist = dist

    return max_dist < max_pairwise_dist, max_dist


def match_embeddings(
    embeddings: list[np.ndarray],
    embedding_cache: EmbeddingCache,
    threshold: float,
) -> MatchOutcome:
    """Verify multi-frame consistency then match L2-normalised mean against cache."""
    consistent, max_dist = check_embedding_consistency(embeddings, threshold)
    if not consistent:
        return MatchOutcome(
            matched=False,
            reason="FACE_INCONSISTENT",
            employee_id=None,
            distance=None,
            consistency_max_dist=round(max_dist, 4),
        )

    if embedding_cache.size == 0:
        return MatchOutcome(
            matched=False,
            reason="FACE_NOT_REGISTERED",
            employee_id=None,
            distance=None,
            consistency_max_dist=round(max_dist, 4),
        )

    mean_emb = np.mean(np.stack(embeddings, axis=0), axis=0).astype(np.float32)
    norm = float(np.linalg.norm(mean_emb))
    if norm > 0.0:
        mean_emb = mean_emb / norm

    employee_id, best_dist = embedding_cache.find_best_match(mean_emb, threshold)
    if employee_id is None:
        return MatchOutcome(
            matched=False,
            reason="FACE_NOT_REGISTERED",
            employee_id=None,
            distance=round(best_dist, 4) if best_dist is not None else None,
            consistency_max_dist=round(max_dist, 4),
        )

    return MatchOutcome(
        matched=True,
        reason=None,
        employee_id=employee_id,
        distance=round(best_dist, 4) if best_dist is not None else None,
        consistency_max_dist=round(max_dist, 4),
    )

