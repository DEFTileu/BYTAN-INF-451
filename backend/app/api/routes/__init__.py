"""API v1 router. ``/health`` and ``/openapi.json`` sit outside ``/api/v1``."""

from fastapi import APIRouter

from app.api.routes import (
    account,
    admin,
    assistant,
    assistant_conversations,
    assistant_drafts,
    auth,
    catalog,
    eligibility,
    profile,
    recommendations,
    registration,
    sdu_platform_auth,
    timetable,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(sdu_platform_auth.router)
api_router.include_router(account.router)
api_router.include_router(assistant.router)
api_router.include_router(assistant_drafts.router)
api_router.include_router(assistant_conversations.router)
api_router.include_router(admin.router)
api_router.include_router(catalog.router)
api_router.include_router(eligibility.router)
api_router.include_router(profile.router)
api_router.include_router(timetable.router)
api_router.include_router(recommendations.router)
api_router.include_router(registration.router)

__all__ = ["api_router"]
