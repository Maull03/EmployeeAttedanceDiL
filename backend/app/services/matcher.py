"""Face embedding consistency check, Euclidean identity matching, and diagnostic strategy evaluators."""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from app.services.embedding_cache import EmbeddingCache

PREPROCESSING_VERSION = "facenet_margin0.1_pil160_v1"


@dataclass(frozen=True)
class MatchDiagnostics:
    """Non-biometric diagnostic telemetry for a single matcher evaluation."""

    embedding_dim: int
    embedding_norm: float
    top_candidates: tuple[tuple[int, float], ...]
    top1_dist: float | None
    top2_dist: float | None
    strategy_scores: dict[str, dict[str, Any]] | None = None


@dataclass(frozen=True)
class MatchOutcome:
    """Result of cross-frame consistency check and identity matching."""

    matched: bool
    reason: Literal["FACE_INCONSISTENT", "FACE_NOT_REGISTERED"] | None
    employee_id: int | None
    distance: float | None
    consistency_max_dist: float | None = None
    diagnostics: MatchDiagnostics | None = None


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


def _compute_mean_embedding(embeddings: list[np.ndarray]) -> tuple[np.ndarray, float]:
    mean_emb = np.mean(np.stack(embeddings, axis=0), axis=0).astype(np.float32)
    norm = float(np.linalg.norm(mean_emb))
    if norm > 0.0:
        mean_emb = mean_emb / norm
    final_norm = float(np.linalg.norm(mean_emb))
    return mean_emb, final_norm


def match_embeddings(
    embeddings: list[np.ndarray],
    embedding_cache: EmbeddingCache,
    threshold: float,
    *,
    collect_strategy_scores: bool = False,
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

    mean_emb, final_norm = _compute_mean_embedding(embeddings)

    find_top_k = getattr(embedding_cache, "find_top_k", None)
    top_candidates: list[tuple[int, float]] = []
    if callable(find_top_k):
        raw_top = find_top_k(mean_emb, k=2)
        if isinstance(raw_top, list):
            top_candidates = [
                (int(eid), round(float(dist), 4)) for eid, dist in raw_top
            ]

    strategy_scores: dict[str, dict[str, Any]] | None = None
    if collect_strategy_scores:
        snapshot_fn = getattr(embedding_cache, "snapshot_templates", None)
        if callable(snapshot_fn):
            strategy_scores = compare_matching_strategies(
                snapshot_fn(),
                mean_emb,
                threshold,
            )

    diag = MatchDiagnostics(
        embedding_dim=int(mean_emb.shape[0]),
        embedding_norm=round(final_norm, 6),
        top_candidates=tuple(top_candidates),
        top1_dist=top_candidates[0][1] if len(top_candidates) >= 1 else None,
        top2_dist=top_candidates[1][1] if len(top_candidates) >= 2 else None,
        strategy_scores=strategy_scores,
    )

    employee_id, best_dist = embedding_cache.find_best_match(mean_emb, threshold)
    if employee_id is None:
        return MatchOutcome(
            matched=False,
            reason="FACE_NOT_REGISTERED",
            employee_id=None,
            distance=round(best_dist, 4) if best_dist is not None else None,
            consistency_max_dist=round(max_dist, 4),
            diagnostics=diag,
        )

    return MatchOutcome(
        matched=True,
        reason=None,
        employee_id=employee_id,
        distance=round(best_dist, 4) if best_dist is not None else None,
        consistency_max_dist=round(max_dist, 4),
        diagnostics=diag,
    )


def _rank_employee_distances(
    emp_distances: dict[int, float],
    *,
    strategy: str,
    threshold: float,
) -> dict[str, Any]:
    """Rank distinct employee distances into top-2 diagnostic fields without mutating output."""
    ranked = sorted(emp_distances.items(), key=lambda item: (item[1], item[0]))
    top1_id = int(ranked[0][0]) if len(ranked) >= 1 else None
    top1_dist = round(float(ranked[0][1]), 4) if len(ranked) >= 1 else None
    top2_id = int(ranked[1][0]) if len(ranked) >= 2 else None
    top2_dist = round(float(ranked[1][1]), 4) if len(ranked) >= 2 else None
    decision = "accepted" if (top1_dist is not None and top1_dist < threshold) else "rejected"
    return {
        "strategy": strategy,
        "top1_employee_id": top1_id,
        "top1_distance": top1_dist,
        "top2_employee_id": top2_id,
        "top2_distance": top2_dist,
        "decision": decision,
        "configured_threshold": threshold,
    }


def _flat_nearest_distances(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
) -> dict[int, float]:
    out: dict[int, float] = {}
    for emp_id, items in sorted(templates_by_employee.items()):
        if not items:
            continue
        out[emp_id] = min(float(np.linalg.norm(vec - query)) for _, vec in items)
    return out


def _front_only_distances(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
) -> dict[int, float]:
    out: dict[int, float] = {}
    for emp_id, items in sorted(templates_by_employee.items()):
        fronts = [vec for pose, vec in items if pose == "front"]
        if fronts:
            out[emp_id] = min(float(np.linalg.norm(vec - query)) for vec in fronts)
    return out


def _normalized_centroid_distances(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
) -> dict[int, float]:
    out: dict[int, float] = {}
    for emp_id, items in sorted(templates_by_employee.items()):
        if not items:
            continue
        centroid = np.mean(np.stack([v for _, v in items], axis=0), axis=0).astype(
            np.float32
        )
        norm = float(np.linalg.norm(centroid))
        if norm > 0.0:
            centroid = centroid / norm
        out[emp_id] = float(np.linalg.norm(centroid - query))
    return out


def _top2_pose_mean_distances(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
) -> dict[int, float]:
    out: dict[int, float] = {}
    for emp_id, items in sorted(templates_by_employee.items()):
        if not items:
            continue
        dists = sorted(float(np.linalg.norm(v - query)) for _, v in items)
        top_k = dists[:2]
        out[emp_id] = float(sum(top_k) / len(top_k))
    return out


def compare_matching_strategies(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
    threshold: float,
) -> dict[str, dict[str, Any]]:
    """Evaluate all four matching strategies on one shared query embedding."""
    return {
        "flat_nearest": _rank_employee_distances(
            _flat_nearest_distances(templates_by_employee, query),
            strategy="flat_nearest",
            threshold=threshold,
        ),
        "front_only": _rank_employee_distances(
            _front_only_distances(templates_by_employee, query),
            strategy="front_only",
            threshold=threshold,
        ),
        "normalized_centroid": _rank_employee_distances(
            _normalized_centroid_distances(templates_by_employee, query),
            strategy="normalized_centroid",
            threshold=threshold,
        ),
        "top2_pose_mean": _rank_employee_distances(
            _top2_pose_mean_distances(templates_by_employee, query),
            strategy="top2_pose_mean",
            threshold=threshold,
        ),
    }


def score_flat_nearest(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
    threshold: float,
) -> tuple[int | None, float | None]:
    """Strategy A: minimum Euclidean distance across all individual enrollment poses."""
    ranked = _rank_employee_distances(
        _flat_nearest_distances(templates_by_employee, query),
        strategy="flat_nearest",
        threshold=threshold,
    )
    emp = ranked["top1_employee_id"] if ranked["decision"] == "accepted" else None
    return emp, ranked["top1_distance"]


def score_front_only(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
    threshold: float,
) -> tuple[int | None, float | None]:
    """Strategy B: match exclusively against canonical 'front' pose embeddings."""
    ranked = _rank_employee_distances(
        _front_only_distances(templates_by_employee, query),
        strategy="front_only",
        threshold=threshold,
    )
    emp = ranked["top1_employee_id"] if ranked["decision"] == "accepted" else None
    return emp, ranked["top1_distance"]


def score_normalized_centroid(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
    threshold: float,
) -> tuple[int | None, float | None]:
    """Strategy C: match against one L2-normalized centroid vector per employee."""
    ranked = _rank_employee_distances(
        _normalized_centroid_distances(templates_by_employee, query),
        strategy="normalized_centroid",
        threshold=threshold,
    )
    emp = ranked["top1_employee_id"] if ranked["decision"] == "accepted" else None
    return emp, ranked["top1_distance"]


def score_top2_pose_mean(
    templates_by_employee: Mapping[int, list[tuple[str, np.ndarray]]],
    query: np.ndarray,
    threshold: float,
) -> tuple[int | None, float | None]:
    """Strategy D: mean of the closest 2 poses per employee to damp single-pose outliers."""
    ranked = _rank_employee_distances(
        _top2_pose_mean_distances(templates_by_employee, query),
        strategy="top2_pose_mean",
        threshold=threshold,
    )
    emp = ranked["top1_employee_id"] if ranked["decision"] == "accepted" else None
    return emp, ranked["top1_distance"]
