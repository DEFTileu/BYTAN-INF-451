"""Sign in with SDU Platform. start -> SDU consent -> callback imports profile and transcript (read-only).

Ported from backend/app/services/sdu_platform_auth.py: the PKCE verifier lives encrypted in
sdu_oauth_states, the browser only holds a nonce (its hash is stored), the state is single use.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import timedelta

from anyio import from_thread
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from bytan import sdu_platform
from bytan.config import settings
from bytan.db import Account, SduOAuthState, SduSession, get_db, now
from bytan.sdu_crypto import SessionCipher
from bytan.security import current_auth, start_session

router = APIRouter(prefix="/api/auth/sdu")
NONCE_COOKIE = "bytan_sdu_nonce"
# /api, not /api/auth/sdu: SDU Platform may return to the old backend's callback path (see LEGACY_CALLBACK).
_COOKIE_PATH = "/api"
# The redirect URI already registered with SDU Platform for BYTAN; served by the same handler.
LEGACY_CALLBACK = "/api/v1/auth/sdu-platform/callback"
_STATE_TTL = timedelta(minutes=10)
REUSE_WINDOW = timedelta(seconds=60)
NOTICE_COOKIE = "bytan_notice"  # read once by the sign-in page, so the URL stays plain /login
logger = logging.getLogger(__name__)


def _nonce_hash(nonce: str) -> str:
    # Keyed with a label-derived key, so a leaked nonce hash says nothing about the JWT signing secret.
    key = hmac.new(settings().jwt_secret.encode(), b"bytan-sdu-nonce-v1", hashlib.sha256).digest()
    return hmac.new(key, nonce.encode(), hashlib.sha256).hexdigest()


def _failed_for(request: Request, db: Session) -> RedirectResponse:
    """A repeated callback after a sign-in that already worked goes home, not to an error."""
    try:
        current_auth(request, db)
    except HTTPException:
        return _failed()
    return RedirectResponse("/", status_code=302)


def _failed() -> RedirectResponse:
    response = RedirectResponse("/login", status_code=302)
    response.set_cookie(NOTICE_COOKIE, "sdu", max_age=120, path="/", samesite="lax", secure=settings().cookie_secure)
    response.delete_cookie(NONCE_COOKIE, path=_COOKIE_PATH)
    return response


def _consume_state(db: Session, state: str, nonce: str, cipher: SessionCipher) -> str | None:
    """The PKCE verifier for a valid, unexpired state owned by this browser. Using it leaves it valid
    for REUSE_WINDOW more: SDU Platform can redirect twice (a double-submitted consent), and the
    browser keeps only the second response, so that one must sign in as well."""
    row = db.scalar(select(SduOAuthState).where(SduOAuthState.state == state,
                                                SduOAuthState.nonce_hash == _nonce_hash(nonce)))
    if row is None or row.expires_at <= now():
        return None
    row.expires_at = min(row.expires_at, now() + REUSE_WINDOW)
    db.commit()
    return cipher.decrypt(row.encrypted_verifier)


@router.get("/start")
def start(db: Session = Depends(get_db)):
    if not settings().sdu_client_id:
        return JSONResponse(
            status_code=404,
            content={"error": "not_configured", "message": "Sign in with SDU Platform is not set up here."},
        )
    cipher = SessionCipher.from_settings()  # raises a clear error when the key is missing
    state, nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32), sdu_platform.new_verifier()
    db.execute(delete(SduOAuthState).where(SduOAuthState.expires_at <= now()))
    db.add(SduOAuthState(state=state, encrypted_verifier=cipher.encrypt(verifier),
                         nonce_hash=_nonce_hash(nonce), expires_at=now() + _STATE_TTL))
    db.commit()
    response = RedirectResponse(sdu_platform.authorize_url(state, verifier), status_code=302)
    response.set_cookie(NONCE_COOKIE, nonce, max_age=int(_STATE_TTL.total_seconds()), path=_COOKIE_PATH,
                        httponly=True, samesite="lax", secure=settings().cookie_secure)
    return response


@router.get("/callback")
def callback(
    request: Request,
    code: str | None = Query(default=None, max_length=2048),
    state: str | None = Query(default=None, max_length=256),
    error: str | None = Query(default=None, max_length=128),
    db: Session = Depends(get_db),
):
    nonce = request.cookies.get(NONCE_COOKIE)
    if not state or not nonce:
        return _failed_for(request, db)
    cipher = SessionCipher.from_settings()
    verifier = _consume_state(db, state, nonce, cipher)
    if verifier is None or error or not code:
        return _failed_for(request, db)
    try:
        token = from_thread.run(sdu_platform.exchange_code, code, verifier)
        profile = from_thread.run(sdu_platform.fetch_profile, token)
    except sdu_platform.SduPlatformError as exc:
        logger.warning("sdu sign-in failed: %s", exc)
        return _failed_for(request, db)
    try:
        transcript = from_thread.run(sdu_platform.fetch_transcript, token)
    except sdu_platform.SduPlatformError as exc:
        # Grades are read live from the course list anyway; a transcript outage must not block sign-in.
        logger.warning("sdu transcript unavailable at sign-in: %s", exc)
        transcript = None

    account = db.scalar(select(Account).where(Account.sdu_id == profile["sdu_id"]))
    if account is None:
        # No silent merge: an account (password or SDU) already on this address is never taken over.
        if db.scalar(select(Account.id).where(Account.email == profile["email"])) is not None:
            return _failed_for(request, db)
        account = Account(email=profile["email"], source="sdu", sdu_id=profile["sdu_id"])
        db.add(account)
    account.first_name = profile["first_name"]
    account.last_name = profile["last_name"]
    account.program = profile["program"] or account.program
    account.year = profile["year"] or account.year
    if transcript is not None:
        account.transcript = transcript
    account.synced_at = now()
    try:
        db.commit()
    except IntegrityError:
        # SDU's repeated redirect raced this one and created the account first: sign in to that account.
        db.rollback()
        account = db.scalar(select(Account).where(Account.sdu_id == profile["sdu_id"]))
        if account is None:
            return _failed_for(request, db)

    response = RedirectResponse("/", status_code=302)
    response.delete_cookie(NONCE_COOKIE, path=_COOKIE_PATH)
    auth = start_session(response, db, account)
    db.execute(delete(SduSession).where(SduSession.account_id == account.id, SduSession.expires_at <= now()))
    db.add(SduSession(account_id=account.id, auth_session_id=auth.id, encrypted_token=cipher.encrypt(token),
                      expires_at=sdu_platform.token_expiry(token)))
    db.commit()
    return response
