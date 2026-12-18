"""Initialize an empty isolated SQLite database for Phase FA-2 controlled reproduction."""
from __future__ import annotations

import argparse
import getpass
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_REPRO_DB = PROJECT_ROOT / "data" / "face_accept_repro.db"


def prepare_repro_database(
    db_path: Path,
    *,
    create_admin: bool = False,
    username: str | None = None,
    password: str | None = None,
) -> dict[str, int]:
    """Create schema on a standalone reproduction DB without copying any production data."""
    if str(PROJECT_ROOT) not in sys.path:
        sys.path.insert(0, str(PROJECT_ROOT))

    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    from app.core.security import hash_password
    from app.db.models import (
        Admin,
        AttendanceRecord,
        Base,
        Employee,
        FaceEmbedding,
        VerificationAttempt,
    )

    resolved = db_path.resolve()
    if resolved.name == "app.db":
        raise ValueError("Refusing to run reproduction DB initializer against app.db.")

    resolved.parent.mkdir(parents=True, exist_ok=True)
    db_url = f"sqlite:///{resolved.as_posix()}"
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)

    with Session(engine) as session:
        if create_admin:
            resolved_user = (username or "").strip()
            if not resolved_user:
                raise ValueError("Admin username cannot be empty.")
            resolved_pass = password or ""
            if len(resolved_pass) < 6:
                raise ValueError("Admin password must be at least 6 characters.")
            existing = session.query(Admin).filter_by(username=resolved_user).first()
            if existing is None:
                session.add(Admin(username=resolved_user, password_hash=hash_password(resolved_pass)))
                session.commit()

        return {
            "admins": session.query(Admin).count(),
            "employees": session.query(Employee).count(),
            "face_embeddings": session.query(FaceEmbedding).count(),
            "attendance_records": session.query(AttendanceRecord).count(),
            "verification_attempts": session.query(VerificationAttempt).count(),
        }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Initialize isolated backend/data/face_accept_repro.db with zero copied biometric data."
    )
    parser.add_argument(
        "--db-path",
        type=Path,
        default=DEFAULT_REPRO_DB,
        help=f"Target SQLite file (default: {DEFAULT_REPRO_DB})",
    )
    parser.add_argument(
        "--create-admin",
        action="store_true",
        help="Optionally create an admin account inside the reproduction DB.",
    )
    parser.add_argument("--username", type=str, default=None)
    parser.add_argument("--password", type=str, default=None)
    args = parser.parse_args()

    username = args.username
    password = args.password
    if args.create_admin:
        if not username:
            username = input("Reproduction admin username: ").strip()
        if not password:
            password = getpass.getpass("Reproduction admin password: ")

    counts = prepare_repro_database(
        args.db_path,
        create_admin=args.create_admin,
        username=username,
        password=password,
    )
    print(f"Reproduction DB ready: {args.db_path.resolve()}")
    print("Biometric records copied from production: 0")
    print(f"Row counts: {counts}")


if __name__ == "__main__":
    main()
