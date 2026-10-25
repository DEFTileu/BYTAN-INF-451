"""FastAPI dependency providers, so tests can swap a service without touching the route."""

from __future__ import annotations

from typing import Optional

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.ai.orchestration.openrouter import (
    DEFAULT_MODEL,
    OpenRouterPlanExtractor,
    OpenRouterProvider,
)
from app.api.dependencies.auth import get_current_account, get_optional_account
from app.api.dependencies.data_source import (
    get_data_repository,
    get_data_source_ceiling,
    get_sdu_platform_http,
    get_sdu_settings,
)
from app.core.config import Settings, get_settings
from app.core.errors import (
    SduSessionExpiredError,
    SduSourceDisabledError,
    SduTranscriptAccountRequiredError,
)
from app.db.session import get_session
from app.models.account import AccountModel, AuthMethod
from app.repositories.protocols import DataRepository
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.students import StudentRepository
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService
from app.services.llm_usage import (
    GuardedExtractor,
    GuardedProvider,
    LlmUsageGuard,
    get_llm_usage_guard,
)
from app.services.profile import ProfileService
from app.services.recommendations import RecommendationService
from app.services.sdu_platform_auth import active_platform_token
from app.services.students import StudentResolver
from app.services.timetable import TimetableService
from app.services.transcript import TranscriptService


def get_transcript_service(
    account: AccountModel = Depends(get_current_account),
    ceiling: str = Depends(get_data_source_ceiling),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_sdu_settings),
    http: SduPlatformHttp = Depends(get_sdu_platform_http),
) -> TranscriptService:
    if account.auth_method != AuthMethod.SDU.value:
        raise SduTranscriptAccountRequiredError(
            "Sign in with SDU Platform to read the live transcript."
        )
    if ceiling != "live":
        raise SduSourceDisabledError(
            "SDU accounts are disabled in this deployment (BYTAN_DATA_SOURCE=fixture)."
        )
    token = active_platform_token(session, account, settings)
    if token is None:
        raise SduSessionExpiredError("no active SDU session; sign in with SDU again")
    return TranscriptService(http, token)


def get_catalog_service(
    repository: DataRepository = Depends(get_data_repository),
) -> CatalogService:
    return CatalogService(repository)


def get_student_repository(session: Session = Depends(get_session)) -> StudentRepository:
    return StudentRepository(session)


def get_student_resolver(
    students: StudentRepository = Depends(get_student_repository),
    catalog: CatalogService = Depends(get_catalog_service),
) -> StudentResolver:
    """The one "which student?" rule (app.services.students), wired with the stored records.

    Profile, eligibility and recommendations all depend on this, so within one request they cannot
    disagree about the student. The repository only touches the database for a signed-in caller's
    own record; the anonymous fixture path stays database-free.
    """

    return StudentResolver(catalog_service=catalog, students=students)


def get_assistant_service(
    repository: DataRepository = Depends(get_data_repository),
    resolver: StudentResolver = Depends(get_student_resolver),
    account: Optional[AccountModel] = Depends(get_optional_account),
    guard: LlmUsageGuard = Depends(get_llm_usage_guard),
    request: Request = None,
) -> AssistantService:
    settings = get_settings()
    extractor = None
    agent_provider = None
    # Anonymous callers stay on the local interpreter; only a signed-in account reaches the paid
    # model, and every call goes through the usage guard.
    if settings.bytan_llm_provider == "openrouter" and account is not None:
        account_id = str(account.id)
        ip = request.client.host if request is not None and request.client else "unknown"
        model = settings.bytan_llm_model or DEFAULT_MODEL
        extractor = GuardedExtractor(
            OpenRouterPlanExtractor(settings.bytan_llm_api_key, model), guard, account_id, ip
        )
        agent_provider = GuardedProvider(
            OpenRouterProvider(settings.bytan_llm_api_key, model), guard, account_id, ip
        )
    return AssistantService(
        repository=repository, resolver=resolver, extractor=extractor, agent_provider=agent_provider
    )


def get_eligibility_service(
    resolver: StudentResolver = Depends(get_student_resolver),
) -> EligibilityService:
    return EligibilityService(resolver=resolver)


def get_timetable_service(
    catalog: CatalogService = Depends(get_catalog_service),
) -> TimetableService:
    return TimetableService(catalog)


def get_recommendation_service(
    resolver: StudentResolver = Depends(get_student_resolver),
) -> RecommendationService:
    return RecommendationService(resolver=resolver)


def get_profile_service(
    resolver: StudentResolver = Depends(get_student_resolver),
) -> ProfileService:
    return ProfileService(resolver=resolver)
