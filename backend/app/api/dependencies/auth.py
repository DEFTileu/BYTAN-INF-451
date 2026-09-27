"""Session dependency.

Resolves the session cookie to the authenticated ``AccountModel`` or raises the app's generic 401.
A later story protects an endpoint by adding ``Depends(get_current_account)`` — not by re-parsing
the cookie itself.
"""

from __future__ import annotations

from typing import Optional

from fastapi import Depends, Request

from app.api.dependencies.services import get_account_service
from app.core.errors import NotAuthenticatedError
from app.core.session import SESSION_COOKIE_NAME, decode_session_token
from app.models.account import AccountModel
from app.services.auth import AccountService

_NOT_AUTHENTICATED_MESSAGE = "Authentication required."


def get_optional_account(
    request: Request,
    service: AccountService = Depends(get_account_service),
) -> Optional[AccountModel]:
    """The account for this request's session, or ``None`` when there is no valid one.

    For an endpoint that is *better* with a session but must still answer without one — the
    profile read, which personalizes to the account's linked student when it can and otherwise
    serves the fixture demo student (``app.services.profile``). An endpoint that requires a session
    depends on :func:`get_current_account` instead; never on this one plus an ``if`` in the route.
    """

    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None

    account_id = decode_session_token(token)
    if account_id is None:
        return None

    return service.get_by_id(account_id)


def get_current_account(
    account: Optional[AccountModel] = Depends(get_optional_account),
) -> AccountModel:
    if account is None:
        raise NotAuthenticatedError(_NOT_AUTHENTICATED_MESSAGE)
    return account
