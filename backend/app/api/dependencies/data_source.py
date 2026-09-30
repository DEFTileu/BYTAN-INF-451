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
from app.services.data_source import select_repository
from app.services.sdu_auth import ensure_portal_session


def get_data_source_ceiling() -> str:
    return get_settings().bytan_data_source


def get_sdu_settings() -> Settings:
    return get_settings()


def get_data_repository(
    account: Optional[AccountModel] = Depends(get_optional_account),
    ceiling: str = Depends(get_data_source_ceiling),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_sdu_settings),
) -> DataRepository:
    ensure_portal_session(session, account, ceiling, settings)
    return select_repository(account, ceiling)
