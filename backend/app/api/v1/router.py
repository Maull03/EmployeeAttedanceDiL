"""Version 1 API router registration."""
from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.attendance import router as attendance_router
from app.api.v1.auth import router as auth_router
from app.api.v1.employees import router as employees_router
from app.api.v1.evaluation import router as evaluation_router
from app.api.v1.health import router as health_router
from app.api.v1.reports import router as reports_router
from app.api.v1.workstation import router as workstation_router
from app.core.config import settings

router = APIRouter(prefix="/api/v1")
router.include_router(health_router)
router.include_router(auth_router)
router.include_router(workstation_router)
router.include_router(employees_router)
router.include_router(attendance_router)
router.include_router(reports_router)
router.include_router(evaluation_router)

if settings.APP_ENV.lower() == "dev":
    from app.api.v1.dev import router as dev_router

    router.include_router(dev_router)
