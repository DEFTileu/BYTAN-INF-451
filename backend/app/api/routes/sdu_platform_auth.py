"""Sign in with SDU Platform (BYTAN-78). Issues the same session cookie as the other doors."""

from __future__ import annotations

from typing import Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Cookie, Depends, Query
from fastapi.responses import RedirectResponse

from app.api.dependencies.data_source import get_sdu_settings
from app.api.dependencies.sdu import get_sdu_platform_auth_service
from app.core.config import Settings
from app.core.errors import BytanError, SduPlatformDeniedError, SduPlatformFailedError
from app.core.session import create_session_token, set_session_cookie
from app.schemas.common import ErrorResponse
from app.services.sdu_platform_auth import STATE_TTL, SduPlatformAuthService

router = APIRouter(prefix="/auth/sdu-platform", tags=["auth"])

#: The nonce that binds a started sign-in to its browser. Scoped to these routes only.
NONCE_COOKIE_NAME = "bytan_sdu_platform_nonce"
_NONCE_COOKIE_PATH = "/api/v1/auth/sdu-platform"


def _login_redirect(settings: Settings, reason: str) -> RedirectResponse:
    response = RedirectResponse(
        f"{settings.frontend_url}/login?{urlencode({'reason': reason})}", status_code=302
    )
    response.delete_cookie(NONCE_COOKIE_NAME, path=_NONCE_COOKIE_PATH)
    return response


@router.get(
    "/start",
    status_code=302,
    response_class=RedirectResponse,
    operation_id="sdu_platform_start",
    summary="Redirect the browser to SDU Platform to approve read-only access",
    responses={
        302: {"description": "Redirect to SDU Platform's authorize endpoint (PKCE S256)."},
        403: {
            "model": ErrorResponse,
            "description": "Sign in with SDU Platform is not configured on this deployment "
            "(code: sdu_platform_unavailable).",
        },
    },
)
def sdu_platform_start(
    service: SduPlatformAuthService = Depends(get_sdu_platform_auth_service),
    settings: Settings = Depends(get_sdu_settings),
) -> RedirectResponse:
    started = service.begin()
    response = RedirectResponse(started.url, status_code=302)
    response.set_cookie(
        key=NONCE_COOKIE_NAME,
        value=started.nonce,
        max_age=int(STATE_TTL.total_seconds()),
        path=_NONCE_COOKIE_PATH,
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
    )
    return response


@router.get(
    "/callback",
    status_code=302,
    response_class=RedirectResponse,
    operation_id="sdu_platform_callback",
    summary="Finish the SDU Platform sign-in and redirect back to the app",
    responses={
        302: {
            "description": "Success: redirect to the app with the session cookie set. Any "
            "failure: redirect to /login?reason=<code> where code is one of sdu_platform_denied, "
            "sdu_platform_failed, sdu_platform_state_invalid, sdu_platform_unavailable, "
            "sdu_sign_in_closed, local_account_exists, sdu_email_conflict."
        },
    },
)
def sdu_platform_callback(
    code: Optional[str] = Query(default=None, max_length=2048),
    state: Optional[str] = Query(default=None, max_length=256),
    error: Optional[str] = Query(default=None, max_length=128),
    nonce: Optional[str] = Cookie(default=None, alias=NONCE_COOKIE_NAME),
    service: SduPlatformAuthService = Depends(get_sdu_platform_auth_service),
    settings: Settings = Depends(get_sdu_settings),
) -> RedirectResponse:
    if error is not None:
        failure = SduPlatformDeniedError if error == "access_denied" else SduPlatformFailedError
        return _login_redirect(settings, failure.code)
    try:
        if not code:
            raise SduPlatformFailedError("SDU Platform returned no code.")
        account = service.complete(code, state or "", nonce)
    except BytanError as exc:
        return _login_redirect(settings, exc.code)

    response = RedirectResponse(f"{settings.frontend_url}/", status_code=302)
    response.delete_cookie(NONCE_COOKIE_NAME, path=_NONCE_COOKIE_PATH)
    set_session_cookie(response, create_session_token(account.id))
    return response
