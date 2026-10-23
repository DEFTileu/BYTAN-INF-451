"""Sync HTTP access to SDU Platform: the OAuth endpoints and the read-only ``data:read`` API.

No message here carries a request detail: a code, verifier or bearer token must never reach a log.
"""

from __future__ import annotations

import base64
import binascii
import json
import threading
from datetime import datetime, timedelta, timezone
from http.cookiejar import CookiePolicy
from typing import Any, Dict, Optional
from urllib.parse import quote

import httpx

from app.core.config import Settings
from app.core.errors import (
    DataUnavailableError,
    SduPlatformDeniedError,
    SduPlatformFailedError,
    SduSessionExpiredError,
)
from app.core.execution_budget import remaining_seconds
from app.repositories.sdu_platform.profile import SduIdentity, map_identity

_TIMEOUT = httpx.Timeout(20.0, connect=10.0)
#: SDU Platform issues 30-day tokens; used when the JWT carries no readable ``exp``.
DEFAULT_TOKEN_LIFETIME = timedelta(days=30)
UNREACHABLE_MESSAGE = "SDU Platform is unreachable right now."


def token_expiry(token: str, now: datetime) -> datetime:
    """The token's own ``exp``, read without verifying the signature: BYTAN only needs to know
    when to stop using it, and SDU Platform is the one that validates it."""

    fallback = now + DEFAULT_TOKEN_LIFETIME
    parts = token.split(".")
    if len(parts) != 3:
        return fallback
    try:
        padded = parts[1] + "=" * (-len(parts[1]) % 4)
        exp = json.loads(base64.urlsafe_b64decode(padded)).get("exp")
    except (binascii.Error, ValueError, AttributeError):
        return fallback
    if isinstance(exp, bool) or not isinstance(exp, (int, float)):
        return fallback
    try:
        expires_at = datetime.fromtimestamp(exp, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return fallback
    return expires_at if expires_at > now else fallback


class _NoCookies(CookiePolicy):
    """The client is shared by every user, so an upstream Set-Cookie must never be stored."""

    netscape = True
    rfc2965 = hide_cookie2 = False

    def set_ok(self, cookie, request):
        return False

    def return_ok(self, cookie, request):
        return False

    def domain_return_ok(self, domain, request):
        return False

    def path_return_ok(self, path, request):
        return False


class SduPlatformHttp:
    def __init__(self, base_url: str, transport: Optional[httpx.BaseTransport] = None) -> None:
        self.base_url = base_url.rstrip("/")
        self._transport = transport
        self._shared: Optional[httpx.Client] = None
        self._lock = threading.Lock()

    @classmethod
    def from_settings(
        cls, settings: Settings, transport: Optional[httpx.BaseTransport] = None
    ) -> SduPlatformHttp:
        return cls(settings.sdu_platform_base_url, transport)

    def _client(self) -> httpx.Client:
        """One pooled client per instance, created on first use. httpx clients are thread-safe,
        so concurrent requests share it; ``close`` releases the pool."""

        with self._lock:
            if self._shared is None or self._shared.is_closed:
                self._shared = httpx.Client(
                    base_url=self.base_url,
                    timeout=_TIMEOUT,
                    follow_redirects=False,
                    transport=self._transport,
                )
                self._shared.cookies.jar.set_policy(_NoCookies())
            return self._shared

    def close(self) -> None:
        with self._lock:
            client, self._shared = self._shared, None
        if client is not None:
            client.close()

    def authorize_url(self, query: str) -> str:
        return f"{self.base_url}/oauth/authorize?{query}"

    def exchange_code(self, code: str, verifier: str, client_id: str, redirect_uri: str) -> str:
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": client_id,
            "code_verifier": verifier,
        }
        body = self._sign_in_call("POST", "/oauth/token", data=data)
        token = body.get("access_token")
        if not isinstance(token, str) or not token:
            raise SduPlatformFailedError("SDU Platform returned no access token.")
        return token

    def identity(self, token: str) -> SduIdentity:
        return map_identity(self._sign_in_call("GET", "/auth/me", token=token))

    def _sign_in_call(
        self,
        method: str,
        path: str,
        data: Optional[Dict[str, str]] = None,
        token: Optional[str] = None,
    ) -> Dict[str, Any]:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        try:
            response = self._client().request(method, path, data=data, headers=headers)
        except (httpx.HTTPError, RuntimeError):
            raise SduPlatformFailedError(UNREACHABLE_MESSAGE) from None
        if response.status_code == 403 and path == "/oauth/token":
            raise SduPlatformDeniedError("SDU Platform refused this account.")
        if response.status_code != 200:
            raise SduPlatformFailedError("SDU Platform rejected the sign-in.")
        try:
            body = response.json()
        except ValueError:
            raise SduPlatformFailedError("SDU Platform answered with an unreadable body.") from None
        if not isinstance(body, dict):
            raise SduPlatformFailedError("SDU Platform answered with an unreadable body.")
        return body

    def get_json(self, path: str, token: str, missing_ok: bool = False) -> Optional[Any]:
        """A bearer-authenticated GET. 401/403 mean the token is dead and the student signs in
        again; ``missing_ok`` turns a 404/422 ("no such course this term") into ``None``."""

        try:
            client = self._client()
            remaining = remaining_seconds()
            timeout = min(20.0, remaining) if remaining is not None else _TIMEOUT
            with client.stream(
                "GET", path, headers={"Authorization": f"Bearer {token}"}, timeout=timeout
            ) as response:
                chunks = []
                size = 0
                for chunk in response.iter_bytes():
                    remaining_seconds()
                    size += len(chunk)
                    if size > 8_000_000:
                        raise DataUnavailableError("SDU Platform response is too large.")
                    chunks.append(chunk)
                response = httpx.Response(response.status_code, content=b"".join(chunks))
            remaining_seconds()
        except (httpx.HTTPError, RuntimeError):
            raise DataUnavailableError(UNREACHABLE_MESSAGE) from None
        if response.status_code in (401, 403):
            raise SduSessionExpiredError("SDU Platform rejected the stored token; sign in again")
        if missing_ok and response.status_code in (404, 422):
            return None
        if response.status_code != 200:
            raise DataUnavailableError("SDU Platform could not serve that request.")
        try:
            return response.json()
        except ValueError:
            raise DataUnavailableError("SDU Platform answered with an unreadable body.") from None


def sections_path(course_code: str) -> str:
    return f"/api/courses/sections/{quote(course_code.strip(), safe='')}"


_shared_http: Dict[str, SduPlatformHttp] = {}
_shared_http_lock = threading.Lock()


def shared_http(settings: Settings) -> SduPlatformHttp:
    """The process-wide instance for the configured base URL, so requests reuse connections."""

    key = settings.sdu_platform_base_url.rstrip("/")
    with _shared_http_lock:
        if key not in _shared_http:
            _shared_http[key] = SduPlatformHttp.from_settings(settings)
        return _shared_http[key]


def close_shared_http() -> None:
    with _shared_http_lock:
        instances = list(_shared_http.values())
        _shared_http.clear()
    for instance in instances:
        instance.close()
