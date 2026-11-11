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
VERIFIER_COOKIE = "bytan_sdu_verifier"
_COOKIE_PATH = "/api/auth/sdu"
_STATE_TTL_SECONDS = 600
_FAILED = "/login?error=sdu"
logger = logging.getLogger(__name__)


def _clear_cookies(response: RedirectResponse) -> RedirectResponse:
    for name in (STATE_COOKIE, VERIFIER_COOKIE):
        response.delete_cookie(name, path=_COOKIE_PATH)
    return response


def _failed() -> RedirectResponse:
    return _clear_cookies(RedirectResponse(_FAILED, status_code=302))


@router.get("/start")
def start():
    if not settings().sdu_client_id:
        return JSONResponse(
            status_code=404,
            content={"error": "not_configured", "message": "Sign in with SDU Platform is not set up here."},
        )
    state = secrets.token_urlsafe(32)
    verifier = sdu_platform.new_verifier()
    response = RedirectResponse(sdu_platform.authorize_url(state, verifier), status_code=302)
    for name, value in ((STATE_COOKIE, state), (VERIFIER_COOKIE, verifier)):
        response.set_cookie(
            name,
            value,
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
    verifier = request.cookies.get(VERIFIER_COOKIE)
    if error or not code or not state or not expected or not verifier or not hmac.compare_digest(state, expected):
        return _failed()
    try:
        token = await sdu_platform.exchange_code(code, verifier)
        profile = await sdu_platform.fetch_profile(token)
        transcript = await sdu_platform.fetch_transcript(token)
    except sdu_platform.SduPlatformError as exc:
        logger.warning("sdu sign-in failed: %s", exc)
        return _failed()

    account = db.scalar(select(Account).where(Account.sdu_id == profile["sdu_id"]))
    if account is None:
        # No silent merge: an account (password or SDU) already on this address is never taken over.
        if db.scalar(select(Account.id).where(Account.email == profile["email"])) is not None:
            return _failed()
        account = Account(email=profile["email"], source="sdu", sdu_id=profile["sdu_id"])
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

    response = _clear_cookies(RedirectResponse("/", status_code=302))
    start_session(response, db, account)
    return response
