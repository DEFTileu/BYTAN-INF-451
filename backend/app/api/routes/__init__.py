"""API v1 router.

All application endpoints live under ``/api/v1``. ``/health`` and ``/openapi.json`` sit outside it.
"""

from fastapi import APIRouter

from app.api.routes import auth, catalog, eligibility, recommendations, timetable

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(catalog.router)
api_router.include_router(eligibility.router)
api_router.include_router(timetable.router)
api_router.include_router(recommendations.router)

__all__ = ["api_router"]
