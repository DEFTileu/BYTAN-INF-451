"""Providers for the SDU sign-in service."""

from __future__ import annotations

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies.data_source import (
    get_data_source_ceiling,
    get_portal_http,
    get_sdu_platform_http,
    get_sdu_settings,
)
from app.core.config import Settings
from app.db.session import get_session
from app.repositories.sdu.portal.http import PortalHttp
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.services.sdu_auth import SduAuthService
from app.services.sdu_platform_auth import SduPlatformAuthService


def get_sdu_auth_service(
    session: Session = Depends(get_session),
    portal_http: PortalHttp = Depends(get_portal_http),
    settings: Settings = Depends(get_sdu_settings),
    ceiling: str = Depends(get_data_source_ceiling),
) -> SduAuthService:
    return SduAuthService(session, portal_http, settings, ceiling)


def get_sdu_platform_auth_service(
    session: Session = Depends(get_session),
    http: SduPlatformHttp = Depends(get_sdu_platform_http),
    settings: Settings = Depends(get_sdu_settings),
    ceiling: str = Depends(get_data_source_ceiling),
) -> SduPlatformAuthService:
    return SduPlatformAuthService(session, http, settings, ceiling)
