"""FastAPI dependency providers, so tests can swap a service without touching the route."""

from __future__ import annotations

from fastapi import Depends
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.services.auth import AccountService
from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService
from app.services.profile import ProfileService
from app.services.recommendations import RecommendationService
from app.services.timetable import TimetableService


def get_catalog_service() -> CatalogService:
    return CatalogService()


def get_account_service(session: Session = Depends(get_session)) -> AccountService:
    """The only service so far that needs a real database session — see app/db/session.py."""

    return AccountService(session)


def get_eligibility_service() -> EligibilityService:
    return EligibilityService()


def get_timetable_service() -> TimetableService:
    return TimetableService()


def get_recommendation_service() -> RecommendationService:
    return RecommendationService()


def get_profile_service() -> ProfileService:
    return ProfileService()
