"""FastAPI dependency providers, so tests can swap a service without touching the route."""

from __future__ import annotations

from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService
from app.services.recommendations import RecommendationService
from app.services.timetable import TimetableService


def get_catalog_service() -> CatalogService:
    return CatalogService()


def get_eligibility_service() -> EligibilityService:
    return EligibilityService()


def get_timetable_service() -> TimetableService:
    return TimetableService()


def get_recommendation_service() -> RecommendationService:
    return RecommendationService()
