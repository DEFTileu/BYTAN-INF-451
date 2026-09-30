"""Which data repository a request reads, decided from the authenticated principal.

``BYTAN_DATA_SOURCE`` is a ceiling on what a deployment allows, not the choice itself: the choice
is the account's ``auth_method``. No session (the anonymous demo) and ``local`` accounts read the
synthetic fixtures. An ``sdu`` account never falls back to fixtures: it is refused under the
``fixture`` ceiling, and under ``live`` it fails explicitly until the SDU client exists.
"""

from __future__ import annotations

from typing import Optional

from app.core.errors import SduSourceDisabledError, SduSourceUnavailableError
from app.models.account import AccountModel, AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.repositories.protocols import DataRepository


def select_repository(account: Optional[AccountModel], ceiling: str) -> DataRepository:
    if account is None or account.auth_method == AuthMethod.LOCAL.value:
        return FixtureRepository()

    if ceiling != "live":
        raise SduSourceDisabledError(
            "SDU portal accounts are disabled in this deployment (BYTAN_DATA_SOURCE=fixture)."
        )
    raise SduSourceUnavailableError("SDU portal data is not available yet for this account.")
