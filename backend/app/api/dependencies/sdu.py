"""Providers for the SDU sign-in service."""

from __future__ import annotations

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies.data_source import get_data_source_ceiling, get_sdu_settings
from app.core.config import Settings
from app.db.session import get_session
from app.repositories.sdu.portal.http import PortalHttp
from app.services.sdu_auth import SduAuthService


def get_portal_http(settings: Settings = Depends(get_sdu_settings)) -> PortalHttp:
    return PortalHttp.from_settings(settings)


def get_sdu_auth_service(
    session: Session = Depends(get_session),
    portal_http: PortalHttp = Depends(get_portal_http),
    settings: Settings = Depends(get_sdu_settings),
    ceiling: str = Depends(get_data_source_ceiling),
) -> SduAuthService:
    return SduAuthService(session, portal_http, settings, ceiling)
