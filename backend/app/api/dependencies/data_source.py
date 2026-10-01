"""Per-request data repository, resolved from the session's account (app.services.data_source)."""

from __future__ import annotations

from typing import Optional

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_optional_account
from app.core.config import Settings, get_settings
from app.db.session import get_session
from app.models.account import AccountModel
from app.repositories.protocols import DataRepository
from app.repositories.sdu.portal.http import PortalHttp
from app.repositories.sdu.portal.transport import PortalTransport
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.repository import SduPlatformRepository
from app.services.data_source import select_repository
from app.services.sdu_auth import active_portal_session
from app.services.sdu_platform_auth import active_platform_token


def get_data_source_ceiling() -> str:
    return get_settings().bytan_data_source


def get_sdu_settings() -> Settings:
    return get_settings()


def get_portal_http(settings: Settings = Depends(get_sdu_settings)) -> PortalHttp:
    return PortalHttp.from_settings(settings)


def get_sdu_platform_http(settings: Settings = Depends(get_sdu_settings)) -> SduPlatformHttp:
    return SduPlatformHttp.from_settings(settings)


def get_data_repository(
    account: Optional[AccountModel] = Depends(get_optional_account),
    ceiling: str = Depends(get_data_source_ceiling),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_sdu_settings),
    portal_http: PortalHttp = Depends(get_portal_http),
    platform_http: SduPlatformHttp = Depends(get_sdu_platform_http),
) -> DataRepository:
    def portal_transport_for(sdu_account: AccountModel) -> Optional[PortalTransport]:
        phpsessid = active_portal_session(session, sdu_account, settings)
        if phpsessid is None:
            return None
        return portal_http.for_session(phpsessid)

    def platform_repository_for(sdu_account: AccountModel) -> Optional[DataRepository]:
        token = active_platform_token(session, sdu_account, settings)
        if token is None:
            return None
        return SduPlatformRepository(platform_http, token)

    return select_repository(account, ceiling, portal_transport_for, platform_repository_for)
