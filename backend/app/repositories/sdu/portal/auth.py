"""SDU portal sign-in: the login POST and the e-mailed 2FA step.

The password is passed through to the portal and dropped; nothing here stores or logs it, and no
exception message contains it.
"""

from __future__ import annotations

import enum
from dataclasses import dataclass
from typing import Dict, Optional

import httpx

from app.core.errors import DataUnavailableError
from app.repositories.sdu.portal.http import (
    UNREACHABLE_MESSAGE,
    PortalHttp,
    looks_like_login_page,
    strip_bom,
)

_LOGIN_PATH = "/loginAuth.php"
_VERIFY_PATH = "/verification.php"
_INDEX_PATH = "/index.php"


class LoginOutcome(str, enum.Enum):
    SIGNED_IN = "signed_in"
    NEEDS_2FA = "needs_2fa"
    REJECTED = "rejected"


@dataclass(frozen=True)
class LoginResult:
    outcome: LoginOutcome
    phpsessid: Optional[str] = None


def _phpsessid(client: httpx.Client) -> Optional[str]:
    found = None
    for cookie in client.cookies.jar:
        if cookie.name == "PHPSESSID":
            found = cookie.value
    return found


def _is_signed_in_page(text: str) -> bool:
    """Fail closed: only a page with the logout link counts. A maintenance, lockout or captcha
    page is neither a login form nor proof of a session."""

    text = strip_bom(text)
    return "logout.php" in text and not looks_like_login_page(text)


class PortalAuth:
    def __init__(self, http: PortalHttp) -> None:
        self._http = http

    def login(self, username: str, password: str) -> LoginResult:
        form = {"username": username, "password": password, "modstring": "", "LogIn": " Log in "}
        try:
            with self._http.new_client() as client:
                response = client.post(_LOGIN_PATH, data=form, headers=self._form_headers())
                if _phpsessid(client) is None:
                    # Some deployments only issue the cookie on a plain page fetch.
                    client.get(_INDEX_PATH)
                    response = client.post(_LOGIN_PATH, data=form, headers=self._form_headers())
                phpsessid = _phpsessid(client)
        except httpx.HTTPError:
            raise DataUnavailableError(UNREACHABLE_MESSAGE) from None

        if phpsessid is None:
            return LoginResult(LoginOutcome.REJECTED)
        if _VERIFY_PATH in str(response.url).lower():
            return LoginResult(LoginOutcome.NEEDS_2FA, phpsessid)
        if response.status_code >= 500:
            raise DataUnavailableError(UNREACHABLE_MESSAGE)
        if response.status_code != 200 or not _is_signed_in_page(response.text):
            return LoginResult(LoginOutcome.REJECTED)
        return LoginResult(LoginOutcome.SIGNED_IN, phpsessid)

    def verify(self, username: str, password: str, code: str, phpsessid: str) -> LoginResult:
        """Submit the e-mailed code. A dead pending session and a wrong code both come back
        ``REJECTED``; the caller must not tell them apart."""

        try:
            with self._http.new_client(phpsessid) as client:
                page = client.get(_VERIFY_PATH)
                if page.status_code >= 400 or looks_like_login_page(strip_bom(page.text)):
                    return LoginResult(LoginOutcome.REJECTED)

                form = {
                    "username": username,
                    "password": password,
                    "code": code,
                    "modstring": "",
                    "LogIn": "",
                }
                response = client.post(_VERIFY_PATH, data=form, headers=self._form_headers())
                if response.status_code >= 500:
                    raise DataUnavailableError(UNREACHABLE_MESSAGE)
                if response.status_code != 200:
                    return LoginResult(LoginOutcome.REJECTED)
                text = strip_bom(response.text)
                final_url = str(response.url).lower()
                if (
                    _VERIFY_PATH in final_url
                    or looks_like_login_page(text)
                    or "invalid verification code" in text.lower()
                ):
                    return LoginResult(LoginOutcome.REJECTED)

                if _INDEX_PATH not in final_url:
                    response = client.get(_INDEX_PATH)
                    text = response.text
                    if response.status_code != 200:
                        return LoginResult(LoginOutcome.REJECTED)
                if not _is_signed_in_page(text):
                    return LoginResult(LoginOutcome.REJECTED)
                # The portal may rotate the id on success; keep whichever the jar ends with.
                return LoginResult(LoginOutcome.SIGNED_IN, _phpsessid(client) or phpsessid)
        except httpx.HTTPError:
            raise DataUnavailableError(UNREACHABLE_MESSAGE) from None

    def _form_headers(self) -> Dict[str, str]:
        return {
            "Content-Type": "application/x-www-form-urlencoded",
            "Origin": self._http.base_url,
            "Referer": f"{self._http.base_url}{_INDEX_PATH}",
        }
