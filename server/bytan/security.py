"""Password hashing, JWT access tokens, rotating refresh tokens and the signed-in dependency."""

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import NoReturn

import jwt
from fastapi import Depends, HTTPException, Request, Response
from starlette.requests import HTTPConnection
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from bytan.config import settings
from bytan.db import Account, AuthSession, SduSession, get_db, new_id, now

ACCESS_COOKIE = "bytan_access"
REFRESH_COOKIE = "bytan_refresh"
REFRESH_PATH = "/api/auth"
LEEWAY_SECONDS = 10
REFRESH_GRACE = timedelta(seconds=30)  # a second tab refreshing with the token the first one just rotated


@dataclass
class AuthContext:
    account: Account
    session: AuthSession


def fail(status: int, error: str, message: str, headers: dict[str, str] | None = None) -> NoReturn:
    raise HTTPException(status, detail={"error": error, "message": message}, headers=headers)


class RefreshRaced(Exception):
    """The presented refresh token was rotated moments ago by another request; the session is intact."""


def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"scrypt${salt.hex()}${_scrypt(password, salt).hex()}"


def verify_password(password: str, stored: str) -> bool:
    parts = stored.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    return hmac.compare_digest(_scrypt(password, bytes.fromhex(parts[1])).hex(), parts[2])


# Verified against when the email is unknown, so a miss costs the same as a wrong password.
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def make_access_token(session: AuthSession) -> str:
    cfg = settings()
    issued = now()
    claims = {"sub": session.account_id, "sid": session.id, "jti": new_id(), "iat": issued,
              "exp": issued + timedelta(minutes=cfg.access_minutes), "iss": cfg.jwt_issuer, "typ": "access"}
    return jwt.encode(claims, cfg.jwt_secret, algorithm="HS256")


def decode_access_token(token: str, *, verify_exp: bool = True) -> dict:
    """Raises jwt.ExpiredSignatureError for an expired token, jwt.InvalidTokenError for anything else."""
    cfg = settings()
    claims = jwt.decode(
        token, cfg.jwt_secret, algorithms=["HS256"], issuer=cfg.jwt_issuer, leeway=LEEWAY_SECONDS,
        options={"require": ["sub", "sid", "jti", "iat", "exp", "iss"], "verify_exp": verify_exp},
    )
    if claims.get("typ") != "access":
        raise jwt.InvalidTokenError("wrong token type")
    return claims


def _set_cookies(response: Response, session: AuthSession, refresh_token: str) -> None:
    cfg = settings()
    # The cookie outlives the JWT on purpose: the JWT's own exp answers token_expired, which is what
    # tells the client to refresh. A cookie that vanished at expiry would look like a signed-out user.
    response.set_cookie(ACCESS_COOKIE, make_access_token(session), max_age=cfg.refresh_days * 86400, path="/",
                        httponly=True, samesite="lax", secure=cfg.cookie_secure)
    response.set_cookie(REFRESH_COOKIE, refresh_token, max_age=cfg.refresh_days * 86400, path=REFRESH_PATH,
                        httponly=True, samesite="lax", secure=cfg.cookie_secure)


def clear_cookies(response: Response) -> None:
    cfg = settings()
    response.delete_cookie(ACCESS_COOKIE, path="/", httponly=True, samesite="lax", secure=cfg.cookie_secure)
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_PATH, httponly=True, samesite="lax",
                           secure=cfg.cookie_secure)


def cleared_cookie_headers() -> dict[str, str]:
    """Both Set-Cookie deletions as headers for an HTTPException (distinct key casing keeps both in the dict)."""
    carrier = Response()
    clear_cookies(carrier)
    access, refresh = carrier.headers.getlist("set-cookie")
    return {"Set-Cookie": access, "set-cookie": refresh}


def revoke_session(db: Session, session_id: str) -> None:
    _revoke(db, AuthSession.id == session_id)


def start_session(response: Response, db: Session, account: Account) -> AuthSession:
    refresh_token = secrets.token_urlsafe(32)
    session = AuthSession(account_id=account.id, refresh_hash=_digest(refresh_token),
                          expires_at=now() + timedelta(days=settings().refresh_days))
    db.add(session)
    db.commit()
    _set_cookies(response, session, refresh_token)
    return session


def _revoke(db: Session, *where) -> None:
    """Revoke auth sessions and drop their SDU tokens (those cascade only on delete)."""
    ids = select(AuthSession.id).where(*where)
    db.execute(delete(SduSession).where(SduSession.auth_session_id.in_(ids)))
    db.execute(update(AuthSession).where(*where, AuthSession.revoked_at.is_(None)).values(revoked_at=now()))
    db.commit()


def refresh_session(request: Request, response: Response, db: Session) -> AuthSession | None:
    """Rotate the refresh token. None means invalid; the caller answers 401 refresh_invalid.

    Raises RefreshRaced for a token rotated less than REFRESH_GRACE ago: another tab already holds the new one.
    """
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        return None
    digest = _digest(token)
    session = db.scalar(select(AuthSession).where(AuthSession.refresh_hash == digest).with_for_update())
    if session is None:
        rotated = db.scalar(select(AuthSession).where(AuthSession.previous_hash == digest))
        if rotated is not None and rotated.revoked_at is None and now() - rotated.last_used_at < REFRESH_GRACE:
            raise RefreshRaced
        # An already-rotated token coming back after the grace window means it leaked: kill the whole session.
        _revoke(db, AuthSession.previous_hash == digest)
        return None
    if session.revoked_at is not None or session.expires_at <= now():
        db.rollback()
        return None
    fresh = secrets.token_urlsafe(32)
    session.previous_hash, session.refresh_hash, session.last_used_at = digest, _digest(fresh), now()
    db.commit()
    _set_cookies(response, session, fresh)
    return session


def end_session(request: Request, response: Response, db: Session) -> None:
    """Sign out the session behind the request's cookies, even when its access token has expired."""
    clear_cookies(response)
    sid = None
    token = request.cookies.get(ACCESS_COOKIE)
    if token:
        try:
            sid = decode_access_token(token, verify_exp=False)["sid"]
        except jwt.InvalidTokenError:
            pass
    if sid:
        _revoke(db, AuthSession.id == sid)
    elif refresh := request.cookies.get(REFRESH_COOKIE):
        _revoke(db, AuthSession.refresh_hash == _digest(refresh))


def end_all_sessions(response: Response, db: Session, account: Account) -> None:
    _revoke(db, AuthSession.account_id == account.id)
    clear_cookies(response)


def _bearer(request: HTTPConnection) -> str | None:
    scheme, _, value = request.headers.get("authorization", "").partition(" ")
    return value.strip() if scheme.lower() == "bearer" and value.strip() else None


def current_auth(request: HTTPConnection, db: Session = Depends(get_db)) -> AuthContext:
    token = _bearer(request) or request.cookies.get(ACCESS_COOKIE)
    if not token:
        if request.cookies.get(REFRESH_COOKIE):  # only sent to /api/auth/*, where the client can refresh
            fail(401, "token_expired", "Access token expired")
        fail(401, "unauthenticated", "Sign in to continue")
    try:
        claims = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        fail(401, "token_expired", "Access token expired")
    except jwt.InvalidTokenError:
        fail(401, "unauthenticated", "Sign in to continue")
    return _context(db, claims)


def _context(db: Session, claims: dict) -> AuthContext:
    session = db.get(AuthSession, claims["sid"])
    if session is None or session.revoked_at is not None or session.expires_at <= now():
        fail(401, "unauthenticated", "Sign in to continue")
    account = db.get(Account, session.account_id)
    if account is None or account.id != claims["sub"]:
        fail(401, "unauthenticated", "Sign in to continue")
    return AuthContext(account, session)


def session_auth(db: Session, account_id: str, session_id: str) -> AuthContext:
    """The context of a session authenticated earlier (an open socket), checked again: revoked or expired fails."""
    return _context(db, {"sub": account_id, "sid": session_id})


SOCKET_TICKET_SECONDS = 60


def make_socket_ticket(auth: AuthContext, chat_id: str) -> str:
    """A one-minute pass for one chat's WebSocket. The site and the API are on different hosts in
    production (the site's proxy cannot carry WebSockets), so the socket cannot rely on cookies."""
    cfg = settings()
    issued = now()
    claims = {"sub": auth.account.id, "sid": auth.session.id, "chat": chat_id, "iat": issued,
              "exp": issued + timedelta(seconds=SOCKET_TICKET_SECONDS), "iss": cfg.jwt_issuer, "typ": "socket"}
    return jwt.encode(claims, cfg.jwt_secret, algorithm="HS256")


def ticket_auth(db: Session, ticket: str, chat_id: str) -> AuthContext:
    cfg = settings()
    try:
        claims = jwt.decode(ticket, cfg.jwt_secret, algorithms=["HS256"], issuer=cfg.jwt_issuer,
                            options={"require": ["sub", "sid", "chat", "exp", "iss"]})
    except jwt.InvalidTokenError:
        fail(401, "unauthenticated", "Sign in to continue")
    if claims.get("typ") != "socket" or claims.get("chat") != chat_id:
        fail(401, "unauthenticated", "Sign in to continue")
    return _context(db, claims)


def is_admin(acc: Account) -> bool:
    return acc.id in settings().admin_account_ids


def current_account(auth: AuthContext = Depends(current_auth)) -> Account:
    return auth.account
