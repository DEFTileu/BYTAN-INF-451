"""Password hashing, session cookies and the signed-in account dependency."""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import NoReturn

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete
from sqlalchemy.orm import Session

from bytan.config import settings
from bytan.db import Account, SessionToken, get_db, now

COOKIE = "bytan_session"


def fail(status: int, error: str, message: str) -> NoReturn:
    raise HTTPException(status, detail={"error": error, "message": message})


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


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(response: Response, db: Session, account: Account) -> None:
    token = secrets.token_urlsafe(32)
    days = settings().session_days
    db.add(SessionToken(token_hash=_digest(token), account_id=account.id,
                        expires_at=now() + timedelta(days=days)))
    db.commit()
    response.set_cookie(COOKIE, token, max_age=days * 86400, httponly=True, samesite="lax",
                        secure=settings().cookie_secure)


def end_session(request: Request, response: Response, db: Session) -> None:
    token = request.cookies.get(COOKIE)
    if token:
        db.execute(delete(SessionToken).where(SessionToken.token_hash == _digest(token)))
        db.commit()
    response.delete_cookie(COOKIE, path="/")


def current_account(request: Request, db: Session = Depends(get_db)) -> Account:
    token = request.cookies.get(COOKIE)
    session = db.get(SessionToken, _digest(token)) if token else None
    # SQLite hands back naive datetimes; the stored value is UTC either way.
    if session is None or _aware(session.expires_at) < now():
        fail(401, "unauthenticated", "Sign in to continue")
    return db.get(Account, session.account_id)


def _aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)
