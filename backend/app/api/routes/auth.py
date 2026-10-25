"""E-mail registration, login and session endpoints (BYTAN-12, BYTAN-13), and the sign-in methods
probe (BYTAN-76).

Registration is open only while SDU Platform sign-in is not available (BYTAN-83); otherwise
students arrive through it (``sdu_platform_auth``). The session is a signed JWT carried in an
httpOnly cookie (``app.core.session``); routes only set, clear or read it, they never contain the
signing or verification logic.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status

from app.api.dependencies.accounts import get_account_service, get_session_service
from app.api.dependencies.admin import get_admin_policy
from app.api.dependencies.auth import get_current_account
from app.core.config import Settings, get_settings
from app.core.errors import RegistrationClosedError
from app.core.session import (
    SESSION_COOKIE_NAME,
    clear_session_cookie,
    create_session_token,
    decode_session_claims,
    set_session_cookie,
)
from app.models.account import AccountModel
from app.schemas.auth import AccountRead, LoginRequest, RegisterRequest, SignInMethods
from app.schemas.common import ErrorResponse
from app.services.admin import AdminPolicy
from app.services.auth import AccountService
from app.services.sessions import SessionService
from app.services.sign_in_options import email_registration_available, sign_in_methods

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get(
    "/methods",
    response_model=SignInMethods,
    operation_id="get_sign_in_methods",
    summary="Report which sign-in doors this deployment offers",
)
def get_sign_in_methods(settings: Settings = Depends(get_settings)) -> SignInMethods:
    return sign_in_methods(settings)


@router.post(
    "/register",
    response_model=AccountRead,
    status_code=status.HTTP_201_CREATED,
    operation_id="register_account",
    summary="Create an account from an email and a password and sign it in",
    responses={
        400: {
            "model": ErrorResponse,
            "description": "The address is not an @sdu.edu.kz one (code: validation_error).",
        },
        403: {
            "model": ErrorResponse,
            "description": "SDU Platform sign-in is available, so accounts come from it "
            "(code: registration_closed).",
        },
        409: {
            "model": ErrorResponse,
            "description": "The email is already registered (code: email_already_registered).",
        },
    },
)
def register_account(
    body: RegisterRequest,
    response: Response,
    settings: Settings = Depends(get_settings),
    service: AccountService = Depends(get_account_service),
) -> AccountRead:
    if not email_registration_available(settings):
        raise RegistrationClosedError("Registration is closed: sign in with SDU Platform instead.")
    account = service.register(body.email, body.password)
    set_session_cookie(response, create_session_token(account.id))
    return AccountRead.from_model(account)


@router.post(
    "/login",
    response_model=AccountRead,
    operation_id="login",
    summary="Authenticate with an email and a password and start a session",
    responses={
        401: {
            "model": ErrorResponse,
            "description": "The email or password is wrong (code: invalid_credentials). The "
            "response is identical whether the email is unknown or the password is wrong.",
        }
    },
)
def login(
    body: LoginRequest,
    response: Response,
    service: AccountService = Depends(get_account_service),
) -> AccountRead:
    account = service.authenticate(body.email, body.password)
    token = create_session_token(account.id)
    set_session_cookie(response, token)
    return AccountRead.from_model(account)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="logout",
    summary="Revoke the presented session and clear its cookie",
    description="Revokes only the session whose cookie is presented; the account's other "
    "sessions stay valid. Idempotent: repeating it, or calling it without a session, is a 204.",
)
def logout(
    request: Request,
    response: Response,
    sessions: SessionService = Depends(get_session_service),
) -> None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    claims = decode_session_claims(token) if token else None
    if claims is not None:
        sessions.revoke(claims)
    clear_session_cookie(response)


@router.get(
    "/me",
    response_model=AccountRead,
    operation_id="get_current_account",
    summary="Return the account for the current session",
    responses={
        401: {
            "model": ErrorResponse,
            "description": "No valid session — the cookie is missing, malformed or expired "
            "(code: not_authenticated).",
        }
    },
)
def read_current_account(
    account: AccountModel = Depends(get_current_account),
    policy: AdminPolicy = Depends(get_admin_policy),
) -> AccountRead:
    return AccountRead.from_model(account, policy.is_admin(account))
