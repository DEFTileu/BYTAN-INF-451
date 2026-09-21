"""Session dependency.

Resolves the session cookie to the authenticated ``AccountModel`` or raises the app's generic 401.
A later story protects an endpoint by adding ``Depends(get_current_account)`` — not by re-parsing
the cookie itself.
"""

from __future__ import annotations

from fastapi import Depends, Request

from app.api.dependencies.services import get_account_service
from app.core.errors import NotAuthenticatedError
from app.core.session import SESSION_COOKIE_NAME, decode_session_token
from app.models.account import AccountModel
from app.services.auth import AccountService

_NOT_AUTHENTICATED_MESSAGE = "Authentication required."


def get_current_account(
    request: Request,
    service: AccountService = Depends(get_account_service),
) -> AccountModel:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        raise NotAuthenticatedError(_NOT_AUTHENTICATED_MESSAGE)

    account_id = decode_session_token(token)
    if account_id is None:
        raise NotAuthenticatedError(_NOT_AUTHENTICATED_MESSAGE)

    account = service.get_by_id(account_id)
    if account is None:
        raise NotAuthenticatedError(_NOT_AUTHENTICATED_MESSAGE)

    return account
