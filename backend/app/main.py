"""FastAPI application entry point with lifespan model loading."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.core.config import settings
from app.core.errors import register_error_handlers
from app.db.migrations import ensure_additive_schema
from app.db.session import engine
from app.services.challenge import ChallengeStore
from app.services.embedding_cache import EmbeddingCache

logger = logging.getLogger(__name__)
BACKEND_ROOT = Path(__file__).resolve().parent.parent


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_additive_schema(engine)

    app.state.detector = None
    app.state.recognizer = None
    app.state.landmark_extractor = None
    app.state.embedding_cache = EmbeddingCache()
    app.state.challenge_store = ChallengeStore()

    model_path = BACKEND_ROOT / "models" / settings.YOLO_FILENAME
    if model_path.exists():
        try:
            from app.services.detector import load_detector
            app.state.detector = load_detector(
                model_path, conf=settings.YOLO_CONF, imgsz=settings.YOLO_IMGSZ
            )
            logger.info("YOLOv8 loaded from %s", model_path)
        except Exception:
            logger.exception("Could not load YOLO from %s", model_path)
    else:
        logger.warning("YOLO model not found at %s — run scripts/download_model.py", model_path)

    landmarker_path = BACKEND_ROOT / "models" / settings.LANDMARKER_FILENAME
    if landmarker_path.exists():
        try:
            from app.services.landmarks import load_landmark_extractor
            app.state.landmark_extractor = load_landmark_extractor(landmarker_path)
            logger.info("FaceLandmarker loaded from %s", landmarker_path)
        except Exception:
            logger.exception("Could not load FaceLandmarker from %s", landmarker_path)
    else:
        logger.warning(
            "FaceLandmarker model not found at %s — run scripts/download_model.py",
            landmarker_path,
        )

    try:
        from app.services.recognizer import load_recognizer
        app.state.recognizer = load_recognizer()
        logger.info("FaceNet loaded (vggface2)")
    except Exception:
        logger.exception("Could not load FaceNet")

    from app.db.session import SessionLocal
    db = SessionLocal()
    try:
        app.state.embedding_cache.refresh(db)
        logger.info("Embedding cache: %d embeddings", app.state.embedding_cache.size)
    finally:
        db.close()

    yield

    logger.info("Shutting down...")
    if getattr(app.state, "landmark_extractor", None) is not None:
        try:
            app.state.landmark_extractor.close()
        except Exception:
            logger.exception("Error closing FaceLandmarker")


def mount_spa_if_built(app: FastAPI, dist_dir: Path) -> None:
    """Serve built desktop web SPA from the same origin when web/dist exists."""
    resolved_dist = dist_dir.resolve()
    index_file = resolved_dist / "index.html"
    if not index_file.is_file():
        return

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            return JSONResponse(
                status_code=404,
                content={"detail": "Endpoint tidak ditemukan.", "code": "NOT_FOUND"},
            )
        if full_path:
            candidate = (resolved_dist / full_path).resolve()
            if candidate.is_relative_to(resolved_dist) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(index_file)


def create_app(web_dist_dir: Path | None = None) -> FastAPI:
    app = FastAPI(
        title="Attendance Face Recognition API",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_error_handlers(app)

    from app.api.v1.router import router
    app.include_router(router)

    dist_path = web_dist_dir if web_dist_dir is not None else BACKEND_ROOT.parent / "web" / "dist"
    mount_spa_if_built(app, dist_path)

    return app


app = create_app()
