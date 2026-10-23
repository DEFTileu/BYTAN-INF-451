"""Session tokens: a signed, httpOnly cookie that keeps a BYTAN account logged in.

BYTAN-13 authenticates against our own ``accounts`` table only — there is no SDU single sign-on
here (CLAUDE.md §4, §6). Once a password checks out, the session itself is a JWT carried in an
httpOnly cookie rather than a token handed to JavaScript, so it stays out of reach of any XSS in
the frontend and the browser replays it automatically on every request, which is what makes the
session survive a page reload.

The token is signed, not encrypted, so treat it as an opaque bearer credential: it carries the
account id and standard claims only. No email, name or password material — a proxy that logs this
cookie must not learn anything identifying (CLAUDE.md §11).

Session tokens are signed with ``settings.secret_key``, which defaults to the placeholder
``"CHANGEME"`` so a fresh clone runs out of the box in development. ``assert_can_issue_sessions``
is the guard against that placeholder ever signing a real user's session in production.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Response

from app.core.config import Settings, get_settings

#: One name, one constant — every route and the dependency that reads it agree on this.
SESSION_COOKIE_NAME = "bytan_session"

_ALGORITHM = "HS256"
_DEFAULT_SECRET_KEY = "CHANGEME"
_SUBJECT_CLAIM = "sub"
_SESSION_ID_CLAIM = "jti"


@dataclass(frozen=True)
class SessionClaims:
    account_id: str
    session_id: str
    expires_at: datetime


class InsecureSecretKeyError(RuntimeError):
    """Raised when production would sign or accept sessions using the placeholder secret key."""


def assert_can_issue_sessions(settings: Settings) -> None:
    """Refuse to run production on the placeholder secret key.

    Called once from ``app.main.create_app`` so a misconfigured production deployment fails to
    start rather than silently issuing forgeable session cookies.
    """

    if settings.is_production and settings.secret_key == _DEFAULT_SECRET_KEY:
        raise InsecureSecretKeyError(
            "BYTAN_ENV=production requires a real SECRET_KEY - the placeholder CHANGEME must "
            "never sign session tokens outside development. Generate one with: "
            'python -c "import secrets; print(secrets.token_urlsafe(32))"'
        )


def create_session_token(account_id: str, settings: Optional[Settings] = None) -> str:
    """Sign a session token that carries only ``account_id`` and standard JWT claims."""

    settings = settings or get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        _SUBJECT_CLAIM: account_id,
        _SESSION_ID_CLAIM: uuid.uuid4().hex,
        "iat": now,
        "exp": now + timedelta(minutes=settings.session_token_expire_minutes),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=_ALGORITHM)


def decode_session_claims(
    token: str, settings: Optional[Settings] = None
) -> Optional[SessionClaims]:
    """Return the claims carried by ``token``.

    ``None`` covers every way a cookie can fail to authenticate — missing, malformed, expired,
    signed with a different key, or issued without a session id (so it could never be revoked) —
    so callers get one branch to handle, not a family of exceptions. Whether the session was
    revoked is a database question, answered by ``app.services.sessions``.
    """

    settings = settings or get_settings()
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[_ALGORITHM], options={"require": ["exp"]}
        )
    except jwt.PyJWTError:
        return None

    account_id = payload.get(_SUBJECT_CLAIM)
    session_id = payload.get(_SESSION_ID_CLAIM)
    if not isinstance(account_id, str) or not account_id:
        return None
    if not isinstance(session_id, str) or not session_id:
        return None
    return SessionClaims(
        account_id=account_id,
        session_id=session_id,
        expires_at=datetime.fromtimestamp(payload["exp"], tz=timezone.utc),
    )


def decode_session_token(token: str, settings: Optional[Settings] = None) -> Optional[str]:
    """Return the account id carried by ``token``, or ``None`` if it does not authenticate."""

    claims = decode_session_claims(token, settings)
    return claims.account_id if claims else None


def set_session_cookie(response: Response, token: str, settings: Optional[Settings] = None) -> None:
    """Attach the session cookie to ``response``. HttpOnly, SameSite=Lax, path-wide."""

    settings = settings or get_settings()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=settings.session_token_expire_minutes * 60,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
    )


def clear_session_cookie(response: Response, settings: Optional[Settings] = None) -> None:
    """Clear the session cookie. Safe to call even when no cookie was ever set (logout)."""

    settings = settings or get_settings()
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
    )
