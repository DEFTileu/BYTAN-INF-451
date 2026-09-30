"""Sync HTTP access to the SDU portal.

Everything here is read-only by construction: the only verbs on a signed-in session are a GET and
the portal's own AJAX POST to ``/index.php``, and ``tests/repositories/sdu/portal`` fails the build
if a registration-write action name ever appears in this package (BYTAN never registers anyone).
"""

from __future__ import annotations

from typing import Dict, Mapping, Optional

import httpx

from app.core.config import Settings
from app.core.errors import DataUnavailableError

_BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
_TIMEOUT = httpx.Timeout(30.0, connect=10.0)
UNREACHABLE_MESSAGE = "The SDU portal is unreachable right now."


def strip_bom(text: str) -> str:
    return text.lstrip("﻿")


def looks_like_login_page(text: str) -> bool:
    """True when the portal answered with its login form: bad credentials or a dead session."""

    if "<form" in text and "loginAuth.php" in text:
        return True
    if 'class="loginLink"' in text or "class=loginLink" in text:
        return True
    if "Student number or password is incorrect" in text:
        return True
    return "<title>SDU Student Portal</title>" in text and "logout.php" not in text


def browser_headers() -> Dict[str, str]:
    return {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        "Cache-Control": "no-cache",
        "Upgrade-Insecure-Requests": "1",
        "User-Agent": _BROWSER_UA,
    }


class PortalHttp:
    """Portal connection settings plus a factory for short-lived sync clients."""

    def __init__(
        self,
        base_url: str,
        verify_tls: bool = True,
        transport: Optional[httpx.BaseTransport] = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._verify_tls = verify_tls
        self._transport = transport

    @classmethod
    def from_settings(
        cls, settings: Settings, transport: Optional[httpx.BaseTransport] = None
    ) -> PortalHttp:
        return cls(settings.sdu_base_url, settings.sdu_verify_tls, transport)

    def new_client(self, phpsessid: Optional[str] = None) -> httpx.Client:
        """A client with a fresh cookie jar, seeded with ``phpsessid`` when there is one."""

        client = httpx.Client(
            base_url=self.base_url,
            verify=self._verify_tls,
            timeout=_TIMEOUT,
            follow_redirects=True,
            headers=browser_headers(),
            transport=self._transport,
        )
        if phpsessid:
            client.cookies.set("PHPSESSID", phpsessid)
        return client

    def for_session(self, phpsessid: str) -> PortalSessionClient:
        return PortalSessionClient(self, phpsessid)


class PortalSessionClient:
    """Authenticated page access for one portal session. Both methods hit ``/index.php``."""

    def __init__(self, http: PortalHttp, phpsessid: str) -> None:
        self._http = http
        self._phpsessid = phpsessid

    def get(self, params: Mapping[str, str]) -> str:
        return self._request("GET", params=dict(params))

    def post(self, data: Mapping[str, str]) -> str:
        return self._request("POST", data=dict(data), ajax=True)

    def _request(
        self,
        method: str,
        params: Optional[Dict[str, str]] = None,
        data: Optional[Dict[str, str]] = None,
        ajax: bool = False,
    ) -> str:
        headers = {"X-Requested-With": "XMLHttpRequest"} if ajax else {}
        try:
            with self._http.new_client(self._phpsessid) as client:
                response = client.request(
                    method, "/index.php", params=params, data=data, headers=headers
                )
        except httpx.HTTPError:
            # No chaining: the message must not carry request details into logs.
            raise DataUnavailableError(UNREACHABLE_MESSAGE) from None
        return strip_bom(response.text)
