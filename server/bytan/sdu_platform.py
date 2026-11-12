"""SDU Platform sign-in: OAuth authorization code, read-only (scope data:read).

Ported from backend/app/services/sdu_platform_auth.py and backend/app/repositories/sdu_platform/.
With sdu_live this is the only code that knows SDU's response shapes. Tokens are never logged; the
route stores one encrypted (sdu_crypto) per BYTAN session. Only GET requests and the token exchange are made.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import re
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx

from bytan.config import settings

SCOPE = "data:read"
_TIMEOUT = httpx.Timeout(20.0, connect=10.0)
_STUDENT_NUMBER = re.compile(r"^[a-z0-9._-]{1,32}$")
_SDU_EMAIL = re.compile(r"^[^@\s]+@(stu\.)?sdu\.edu\.kz$")

# Tests swap in an httpx.MockTransport here.
# A MockTransport serves both the async sign-in calls here and the sync reads in sdu_live.
transport: httpx.AsyncBaseTransport | httpx.BaseTransport | None = None

# SDU Platform issues 30-day tokens; used when the JWT carries no readable `exp`.
DEFAULT_TOKEN_LIFETIME = timedelta(days=30)


class SduPlatformError(Exception):
    """Any failure talking to SDU Platform. The message never contains a token."""


def token_expiry(token: str) -> datetime:
    """The token's own `exp`, read without verifying the signature: BYTAN only needs to know when to
    stop using it, and SDU Platform is the one that validates it."""
    now = datetime.now(timezone.utc)
    fallback = now + DEFAULT_TOKEN_LIFETIME
    parts = token.split(".")
    if len(parts) != 3:
        return fallback
    try:
        padded = parts[1] + "=" * (-len(parts[1]) % 4)
        exp = json.loads(base64.urlsafe_b64decode(padded)).get("exp")
        expires_at = datetime.fromtimestamp(exp, tz=timezone.utc)
    except (binascii.Error, ValueError, AttributeError, TypeError, OverflowError, OSError):
        return fallback
    return expires_at if expires_at > now else fallback


def base_url() -> str:
    return settings().sdu_base_url.rstrip("/")


def new_verifier() -> str:
    return secrets.token_urlsafe(48)


def challenge_for(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def authorize_url(state: str, verifier: str) -> str:
    cfg = settings()
    query = urlencode(
        {
            "response_type": "code",
            "client_id": cfg.sdu_client_id,
            "redirect_uri": cfg.sdu_redirect_url,
            "scope": SCOPE,
            "state": state,
            "code_challenge": challenge_for(verifier),
            "code_challenge_method": "S256",
        }
    )
    return f"{base_url()}/oauth/authorize?{query}"


async def _call(method: str, path: str, *, token: str | None = None, data: dict | None = None) -> dict:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    try:
        async with httpx.AsyncClient(
            base_url=base_url(), timeout=_TIMEOUT, follow_redirects=False, transport=transport
        ) as client:
            response = await client.request(method, path, data=data, headers=headers)
    except httpx.HTTPError:
        raise SduPlatformError("SDU Platform is unreachable right now.") from None
    try:
        body = response.json()
    except ValueError:
        body = None
    if response.status_code != 200 or not isinstance(body, dict):
        raise SduPlatformError(f"SDU Platform answered {response.status_code} for {path}.")
    return body


def _clean(value: object, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


async def exchange_code(code: str, verifier: str) -> str:
    cfg = settings()
    body = await _call(
        "POST",
        "/oauth/token",
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": cfg.sdu_redirect_url,
            "client_id": cfg.sdu_client_id,
            "code_verifier": verifier,
        } | ({"client_secret": cfg.sdu_client_secret} if cfg.sdu_client_secret else {}),
    )
    token = body.get("access_token")
    if not isinstance(token, str) or not token:
        raise SduPlatformError("SDU Platform returned no access token.")
    return token


async def fetch_profile(token: str) -> dict:
    me = await _call("GET", "/auth/me", token=token)
    number = str(me.get("student_id") or "").strip().lower()
    if not _STUDENT_NUMBER.match(number):
        raise SduPlatformError("SDU Platform returned an unusable student number.")
    email = _clean(me.get("email"), 255).lower()
    if not _SDU_EMAIL.match(email):
        email = f"{number}@stu.sdu.edu.kz"
    first, _, last = _clean(me.get("fullname"), 160).partition(" ")
    try:
        program = _clean((await _call("GET", "/api/sdu/profile", token=token)).get("program"), 120)
    except SduPlatformError:
        program = ""  # the portal profile is optional; the transcript must still import
    return {
        "sdu_id": number,
        "email": email,
        "first_name": first[:80],
        "last_name": last[:80],
        "program": program,
        "year": None,  # not ported: the old code derived it from the course history
    }


async def fetch_transcript(token: str) -> list[dict]:
    body = await _call("GET", "/api/integrations/v1/transcript", token=token)
    courses = body.get("courses")
    if not isinstance(courses, list):
        raise SduPlatformError("SDU Platform returned an unreadable transcript.")
    rows = []
    for course in courses:
        if (
            not isinstance(course, dict)
            or not isinstance(course.get("course_code"), str)
            or not isinstance(course.get("passed"), bool)
        ):
            raise SduPlatformError("SDU Platform returned an unreadable transcript row.")
        credits = course.get("credits")
        rows.append(
            {
                "code": course["course_code"].strip(),
                "title": _clean(course.get("course_name"), 200),
                "grade": _clean(course.get("letter_grade") or course.get("grade_point"), 20),
                "passed": course["passed"],
                "credits": credits if isinstance(credits, int) and not isinstance(credits, bool) else 0,
            }
        )
    return rows
