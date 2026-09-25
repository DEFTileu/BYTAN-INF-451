"""FastAPI dependency providers, so tests can swap a service without touching the route."""

from __future__ import annotations

from fastapi import Depends
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.repositories.students import StudentRepository
from app.services.account import AccountSettingsService
from app.services.auth import AccountService
from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService
from app.services.profile import ProfileService
from app.services.recommendations import RecommendationService
from app.services.students import StudentResolver
from app.services.timetable import TimetableService


def get_catalog_service() -> CatalogService:
    return CatalogService()


def get_account_service(session: Session = Depends(get_session)) -> AccountService:
    """Registration and login — see app/db/session.py."""

    return AccountService(session)


def get_account_settings_service(
    session: Session = Depends(get_session),
) -> AccountSettingsService:
    return AccountSettingsService(session)


def get_student_repository(session: Session = Depends(get_session)) -> StudentRepository:
    return StudentRepository(session)


def get_student_resolver(
    students: StudentRepository = Depends(get_student_repository),
) -> StudentResolver:
    """The one "which student?" rule (app.services.students), wired with the stored records.

    Profile, eligibility and recommendations all depend on this, so within one request they cannot
    disagree about the student. The repository only touches the database for a signed-in caller's
    own record; the anonymous fixture path stays database-free.
    """

    return StudentResolver(students=students)


def get_eligibility_service(
    resolver: StudentResolver = Depends(get_student_resolver),
) -> EligibilityService:
    return EligibilityService(resolver=resolver)


def get_timetable_service() -> TimetableService:
    return TimetableService()


def get_recommendation_service(
    resolver: StudentResolver = Depends(get_student_resolver),
) -> RecommendationService:
    return RecommendationService(resolver=resolver)


def get_profile_service(
    resolver: StudentResolver = Depends(get_student_resolver),
) -> ProfileService:
    return ProfileService(resolver=resolver)
