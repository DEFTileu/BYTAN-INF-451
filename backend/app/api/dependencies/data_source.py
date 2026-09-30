"""Per-request data repository, resolved from the session's account (app.services.data_source)."""

from __future__ import annotations

from typing import Optional

from fastapi import Depends

from app.api.dependencies.auth import get_optional_account
from app.core.config import get_settings
from app.models.account import AccountModel
from app.repositories.protocols import DataRepository
from app.services.data_source import select_repository


def get_data_source_ceiling() -> str:
    return get_settings().bytan_data_source


def get_data_repository(
    account: Optional[AccountModel] = Depends(get_optional_account),
    ceiling: str = Depends(get_data_source_ceiling),
) -> DataRepository:
    return select_repository(account, ceiling)
