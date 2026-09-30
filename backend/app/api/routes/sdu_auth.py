"""Sign in with the SDU portal (BYTAN-73). Issues the same session cookie as the local login."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from app.api.dependencies.admin import get_admin_policy
from app.api.dependencies.sdu import get_sdu_auth_service
from app.core.session import create_session_token, set_session_cookie
from app.schemas.auth import AccountRead, SduLoginRequest, SduLoginResponse, SduVerifyRequest
from app.schemas.common import ErrorResponse
from app.services.admin import AdminPolicy
from app.services.sdu_auth import SduAuthService

router = APIRouter(prefix="/auth/sdu", tags=["auth"])

_COMMON_ERRORS = {
    403: {
        "model": ErrorResponse,
        "description": "The deployment is offline, BYTAN_DATA_SOURCE=fixture "
        "(code: sdu_source_disabled), or an admin has closed SDU sign-in and the student is not "
        "an admin (code: sdu_sign_in_closed).",
    },
    503: {
        "model": ErrorResponse,
        "description": "The SDU portal is unreachable or timed out (code: data_unavailable).",
    },
}


@router.post(
    "/login",
    response_model=SduLoginResponse,
    operation_id="sdu_login",
    summary="Sign in with SDU portal credentials",
    responses={
        **_COMMON_ERRORS,
        401: {
            "model": ErrorResponse,
            "description": "Wrong student number or password (code: invalid_credentials).",
        },
        409: {
            "model": ErrorResponse,
            "description": "A local BYTAN account already uses this e-mail "
            "(code: local_account_exists).",
        },
    },
)
def sdu_login(
    body: SduLoginRequest,
    response: Response,
    service: SduAuthService = Depends(get_sdu_auth_service),
    policy: AdminPolicy = Depends(get_admin_policy),
) -> SduLoginResponse:
    result = service.login(body.student_id, body.password)
    if result.account is None:
        return SduLoginResponse(requires_2fa=True, challenge_id=result.challenge_id)
    set_session_cookie(response, create_session_token(result.account.id))
    return SduLoginResponse(
        requires_2fa=False,
        account=AccountRead.from_model(result.account, policy.is_admin(result.account)),
    )


@router.post(
    "/verify",
    response_model=AccountRead,
    operation_id="sdu_verify",
    summary="Submit the e-mailed 2FA code and sign in",
    responses={
        **_COMMON_ERRORS,
        401: {
            "model": ErrorResponse,
            "description": "Wrong or expired code, or a used or unknown challenge "
            "(code: invalid_credentials).",
        },
        409: {
            "model": ErrorResponse,
            "description": "A local BYTAN account already uses this e-mail "
            "(code: local_account_exists).",
        },
    },
)
def sdu_verify(
    body: SduVerifyRequest,
    response: Response,
    service: SduAuthService = Depends(get_sdu_auth_service),
    policy: AdminPolicy = Depends(get_admin_policy),
) -> AccountRead:
    account = service.verify(body.challenge_id, body.student_id, body.password, body.code)
    set_session_cookie(response, create_session_token(account.id))
    return AccountRead.from_model(account, policy.is_admin(account))
