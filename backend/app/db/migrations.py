"""Additive SQLite schema migration helper preserving all historical records."""
from __future__ import annotations

import logging

from sqlalchemy import Engine, text

from app.db.models import Base

logger = logging.getLogger(__name__)


def ensure_additive_schema(engine: Engine) -> None:
    """Create missing tables and add new nullable columns without backfilling history."""
    Base.metadata.create_all(bind=engine)

    if engine.dialect.name != "sqlite":
        return

    with engine.begin() as conn:
        rows = conn.execute(text("PRAGMA table_info(attendance_records)")).fetchall()
        existing_cols = {row[1] for row in rows}

        if "check_in_status" not in existing_cols:
            conn.execute(
                text("ALTER TABLE attendance_records ADD COLUMN check_in_status VARCHAR(32)")
            )
            logger.info("Added nullable column attendance_records.check_in_status")

        if "check_out_status" not in existing_cols:
            conn.execute(
                text("ALTER TABLE attendance_records ADD COLUMN check_out_status VARCHAR(32)")
            )
            logger.info("Added nullable column attendance_records.check_out_status")
