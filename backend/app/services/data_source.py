"""Which data repository a request reads, decided from the authenticated principal.

``BYTAN_DATA_SOURCE`` is a ceiling on what a deployment allows, not the choice itself: the choice
is the account's ``auth_method``. No session (the anonymous demo) and ``local`` accounts read the
synthetic fixtures. An ``sdu`` account never falls back to fixtures: it is refused under the
``fixture`` ceiling, and under ``live`` it reads SDU Platform (BYTAN-78) when it holds a token,
else the portal, or is told to sign in again.
"""

from __future__ import annotations

from typing import Callable, Optional

from app.core.errors import SduSessionExpiredError, SduSourceDisabledError
from app.models.account import AccountModel, AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.repositories.protocols import DataRepository
from app.repositories.sdu.live import SduLiveRepository
from app.repositories.sdu.portal.reader import PortalReader
from app.repositories.sdu.portal.transport import PortalTransport

PortalTransportFor = Callable[[AccountModel], Optional[PortalTransport]]
PlatformRepositoryFor = Callable[[AccountModel], Optional[DataRepository]]


def select_repository(
    account: Optional[AccountModel],
    ceiling: str,
    portal_transport_for: PortalTransportFor,
    platform_repository_for: Optional[PlatformRepositoryFor] = None,
) -> DataRepository:
    if account is None or account.auth_method == AuthMethod.LOCAL.value:
        return FixtureRepository()

    if ceiling != "live":
        raise SduSourceDisabledError(
            "SDU portal accounts are disabled in this deployment (BYTAN_DATA_SOURCE=fixture)."
        )
    if platform_repository_for is not None:
        platform = platform_repository_for(account)
        if platform is not None:
            return platform
    transport = portal_transport_for(account)
    if transport is None:
        raise SduSessionExpiredError("no active SDU session; sign in with SDU again")
    return SduLiveRepository(PortalReader(transport))
