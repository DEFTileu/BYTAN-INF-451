"""Which data repository a request reads, decided from the authenticated principal.

``BYTAN_DATA_SOURCE`` is a ceiling on what a deployment allows, not the choice itself: the choice
is the account's ``auth_method``. No session (the anonymous demo) and ``local`` accounts read the
synthetic fixtures. An ``sdu`` account never falls back to fixtures: it is refused under the
``fixture`` ceiling, and under ``live`` it reads SDU Platform (BYTAN-78) when it holds a token,
else is told to sign in again.
"""

from __future__ import annotations

from typing import Callable, Optional

from app.core.errors import SduSessionExpiredError, SduSourceDisabledError
from app.models.account import AccountModel, AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.repositories.protocols import DataRepository

PlatformRepositoryFor = Callable[[AccountModel], Optional[DataRepository]]


def select_repository(
    account: Optional[AccountModel],
    ceiling: str,
    platform_repository_for: PlatformRepositoryFor,
) -> DataRepository:
    if account is None or account.auth_method == AuthMethod.LOCAL.value:
        return FixtureRepository()

    if ceiling != "live":
        raise SduSourceDisabledError(
            "SDU accounts are disabled in this deployment (BYTAN_DATA_SOURCE=fixture)."
        )
    platform = platform_repository_for(account)
    if platform is None:
        raise SduSessionExpiredError("no active SDU session; sign in with SDU again")
    return platform
