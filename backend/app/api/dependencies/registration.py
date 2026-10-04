"""Session-bound registration context and deterministic tools."""

from __future__ import annotations

from typing import Optional

from fastapi import Depends

from app.ai.tools.registry import ToolRegistry
from app.api.dependencies.accounts import get_account_settings_service
from app.api.dependencies.auth import get_optional_account
from app.api.dependencies.services import get_student_resolver
from app.models.account import AccountModel
from app.services.account import AccountSettingsService
from app.services.registration import RegistrationContextService
from app.services.students import StudentResolver


def get_registration_context_service(
    resolver: StudentResolver = Depends(get_student_resolver),
    account: Optional[AccountModel] = Depends(get_optional_account),
    settings: AccountSettingsService = Depends(get_account_settings_service),
) -> RegistrationContextService:
    preferences = settings.get_preferences(account) if account else None
    return RegistrationContextService(resolver, account, preferences)


def get_registration_tools(
    context: RegistrationContextService = Depends(get_registration_context_service),
) -> ToolRegistry:
    return ToolRegistry(
        resolver=context.resolver, account=context.account, preferences=context.preferences
    )
