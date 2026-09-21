"""Account registration endpoints.

Registration only (BYTAN-12). Login, sessions and tokens are BYTAN-13.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.api.dependencies.services import get_account_service
from app.schemas.auth import AccountRead, RegisterRequest
from app.schemas.common import ErrorResponse
from app.services.auth import AccountService

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=AccountRead,
    status_code=status.HTTP_201_CREATED,
    operation_id="register_account",
    summary="Create an account from an email and a password",
    responses={
        409: {
            "model": ErrorResponse,
            "description": "The email is already registered (code: email_already_registered).",
        }
    },
)
def register_account(
    body: RegisterRequest,
    service: AccountService = Depends(get_account_service),
) -> AccountRead:
    account = service.register(body.email, body.password)
    return AccountRead(id=account.id, email=account.email, created_at=account.created_at)
