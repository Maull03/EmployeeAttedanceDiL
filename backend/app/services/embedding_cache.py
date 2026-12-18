"""In-memory embedding cache for fast nearest-neighbour lookup.

Stored in app.state.embedding_cache.
"""
from __future__ import annotations

import threading

import numpy as np
from sqlalchemy.orm import Session

from app.db.models import Employee, FaceEmbedding


class EmbeddingCache:
    """Thread-safe matrix of L2-normalized embeddings for active employees."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._matrix: np.ndarray = np.zeros((0, 512), dtype=np.float32)
        self._employee_ids: list[int] = []
        self._poses: list[str] = []

    def refresh(self, db: Session) -> None:
        """Reload embeddings from DB for all active employees."""
        rows = (
            db.query(FaceEmbedding)
            .join(Employee, FaceEmbedding.employee_id == Employee.id)
            .filter(Employee.is_active.is_(True))
            .all()
        )
        if not rows:
            with self._lock:
                self._matrix = np.zeros((0, 512), dtype=np.float32)
                self._employee_ids = []
                self._poses = []
            return

        embeddings = []
        ids = []
        poses = []
        for row in rows:
            emb = np.frombuffer(row.embedding, dtype=np.float32).copy()
            embeddings.append(emb)
            ids.append(row.employee_id)
            poses.append(row.pose)

        matrix = np.array(embeddings, dtype=np.float32)
        with self._lock:
            self._matrix = matrix
            self._employee_ids = ids
            self._poses = poses

    def snapshot_templates(self) -> dict[int, list[tuple[str, np.ndarray]]]:
        """Return a thread-safe pose-labeled template snapshot for dev strategy diagnostics."""
        with self._lock:
            matrix = self._matrix.copy()
            employee_ids = list(self._employee_ids)
            poses = list(self._poses)

        templates: dict[int, list[tuple[str, np.ndarray]]] = {}
        for idx, emp_id in enumerate(employee_ids):
            pose = poses[idx] if idx < len(poses) else "unknown"
            templates.setdefault(emp_id, []).append((pose, matrix[idx]))
        return templates

    @property
    def size(self) -> int:
        with self._lock:
            return len(self._employee_ids)

    def find_best_match(
        self, query: np.ndarray, threshold: float
    ) -> tuple[int | None, float | None]:
        """Return `(employee_id, distance)` for nearest match within `threshold`."""
        with self._lock:
            matrix = self._matrix
            employee_ids = self._employee_ids

        if matrix.shape[0] == 0:
            return None, None

        diffs = matrix - query
        dists = np.linalg.norm(diffs, axis=1)

        best_idx = int(np.argmin(dists))
        best_dist = float(dists[best_idx])

        if best_dist < threshold:
            return employee_ids[best_idx], best_dist
        return None, best_dist

    def find_top_k(self, query: np.ndarray, k: int = 2) -> list[tuple[int, float]]:
        """Return up to `k` closest distinct `(employee_id, min_distance)` candidates.

        Aggregates multiple pose embeddings belonging to the same employee by their
        minimum Euclidean distance so duplicate pose rows never occupy separate ranks.
        """
        if k <= 0:
            return []

        with self._lock:
            matrix = self._matrix
            employee_ids = self._employee_ids

        if matrix.shape[0] == 0:
            return []

        diffs = matrix - query
        dists = np.linalg.norm(diffs, axis=1)

        best_per_employee: dict[int, float] = {}
        for emp_id, raw_dist in zip(employee_ids, dists):
            dist_val = float(raw_dist)
            prev = best_per_employee.get(emp_id)
            if prev is None or dist_val < prev:
                best_per_employee[emp_id] = dist_val

        ranked = sorted(best_per_employee.items(), key=lambda item: (item[1], item[0]))
        return ranked[:k]
