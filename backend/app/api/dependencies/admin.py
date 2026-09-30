"""Admin providers (BYTAN-77)."""

from __future__ import annotations

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_account
from app.api.dependencies.data_source import get_data_source_ceiling, get_sdu_settings
from app.core.config import Settings
from app.core.errors import AdminRequiredError
from app.db.session import get_session
from app.models.account import AccountModel
from app.services.admin import AdminPolicy, AdminSettingsService
from app.services.app_settings import AppSettingsStore


def get_admin_policy(settings: Settings = Depends(get_sdu_settings)) -> AdminPolicy:
    return AdminPolicy(settings)


def require_admin(
    account: AccountModel = Depends(get_current_account),
    policy: AdminPolicy = Depends(get_admin_policy),
) -> AccountModel:
    if not policy.is_admin(account):
        raise AdminRequiredError("This action is for administrators only.")
    return account


def get_admin_settings_service(
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_sdu_settings),
    ceiling: str = Depends(get_data_source_ceiling),
) -> AdminSettingsService:
    return AdminSettingsService(AppSettingsStore(session), settings, ceiling)
