"""Sign in with SDU Platform. start -> SDU consent -> callback imports profile and transcript (read-only)."""

from __future__ import annotations

import hmac
import logging
import secrets

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from bytan import sdu_platform
from bytan.catalog import demo_student
from bytan.config import settings
from bytan.db import Account, get_db, now
from bytan.security import start_session

router = APIRouter(prefix="/api/auth/sdu")
STATE_COOKIE = "bytan_sdu_state"
_COOKIE_PATH = "/api/auth/sdu"
_STATE_TTL_SECONDS = 600
_FAILED = "/login?error=sdu"
logger = logging.getLogger(__name__)


def _failed() -> RedirectResponse:
    response = RedirectResponse(_FAILED, status_code=302)
    response.delete_cookie(STATE_COOKIE, path=_COOKIE_PATH)
    return response


@router.get("/start")
def start():
    if not settings().sdu_client_id:
        return JSONResponse(
            status_code=404,
            content={"error": "not_configured", "message": "Sign in with SDU Platform is not set up here."},
        )
    state = secrets.token_urlsafe(32)
    response = RedirectResponse(sdu_platform.authorize_url(state), status_code=302)
    response.set_cookie(
        STATE_COOKIE,
        state,
        max_age=_STATE_TTL_SECONDS,
        path=_COOKIE_PATH,
        httponly=True,
        samesite="lax",
        secure=settings().cookie_secure,
    )
    return response


@router.get("/callback")
async def callback(
    request: Request,
    code: str | None = Query(default=None, max_length=2048),
    state: str | None = Query(default=None, max_length=256),
    error: str | None = Query(default=None, max_length=128),
    db: Session = Depends(get_db),
):
    expected = request.cookies.get(STATE_COOKIE)
    if error or not code or not state or not expected or not hmac.compare_digest(state, expected):
        return _failed()
    try:
        token = await sdu_platform.exchange_code(code)
        profile = await sdu_platform.fetch_profile(token)
        transcript = await sdu_platform.fetch_transcript(token)
    except sdu_platform.SduPlatformError as exc:
        logger.warning("sdu sign-in failed: %s", exc)
        return _failed()

    account = db.scalar(select(Account).where(Account.email == profile["email"]))
    if account is not None and account.source != "sdu":
        # Same rule as the old backend: a password account on this address is never merged.
        return _failed()
    if account is None:
        account = Account(email=profile["email"], source="sdu")
        db.add(account)
    account.first_name = profile["first_name"]
    account.last_name = profile["last_name"]
    account.program = profile["program"] or account.program
    account.year = profile["year"] or account.year
    account.transcript = transcript
    account.synced_at = now()
    if not account.study_plan:
        account.study_plan = list(demo_student()["study_plan"])
    db.commit()

    response = RedirectResponse("/", status_code=302)
    response.delete_cookie(STATE_COOKIE, path=_COOKIE_PATH)
    start_session(response, db, account)
    return response
