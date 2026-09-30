"""An invented stand-in for the SDU portal, served through ``httpx.MockTransport``.

It mimics only what BYTAN-73 relies on (from the sibling ``sdu-platform`` repo's behaviour):
loginAuth.php sets a PHPSESSID and either serves the portal or redirects to verification.php,
verification.php wants username + password + code, and any page shown to a dead session is the
login form.
"""

from __future__ import annotations

import uuid
from typing import Dict, List, Optional
from urllib.parse import parse_qs

import httpx

LOGIN_PAGE = '<html><form action="loginAuth.php"><input name="username"></form></html>'
HOME_PAGE = '<html><a href="logout.php">Log out</a></html>'
VERIFY_PAGE = "<html><h1>Enter the code we e-mailed you</h1></html>"


class FakePortal:
    def __init__(
        self,
        student_id: str,
        password: str,
        twofa: bool = False,
        code: str = "123456",
        down: bool = False,
        maintenance: bool = False,
    ) -> None:
        self.maintenance = maintenance
        self.student_id = student_id
        self.password = password
        self.twofa = twofa
        self.code = code
        self.down = down
        self.pending: set = set()
        self.live: set = set()
        self.requests: List[httpx.Request] = []

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handle)

    def _cookie(self, request: httpx.Request) -> Optional[str]:
        for part in request.headers.get("cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == "PHPSESSID":
                return value
        return None

    def _form(self, request: httpx.Request) -> Dict[str, str]:
        return {k: v[0] for k, v in parse_qs(request.content.decode()).items()}

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.down:
            raise httpx.ConnectTimeout("portal down", request=request)

        path = request.url.path
        sess = self._cookie(request)

        if path == "/loginAuth.php":
            form = self._form(request)
            new_sess = sess or f"sess-{uuid.uuid4().hex}"
            cookie = {"set-cookie": f"PHPSESSID={new_sess}; path=/"}
            if self.maintenance:
                return httpx.Response(200, text="<html>Down for maintenance</html>", headers=cookie)
            if form.get("username") != self.student_id or form.get("password") != self.password:
                return httpx.Response(200, text=LOGIN_PAGE, headers=cookie)
            if self.twofa:
                self.pending.add(new_sess)
                return httpx.Response(302, headers={**cookie, "location": "/verification.php"})
            self.live.add(new_sess)
            return httpx.Response(200, text="﻿" + HOME_PAGE, headers=cookie)

        if path == "/verification.php":
            if sess not in self.pending:
                return httpx.Response(200, text=LOGIN_PAGE)
            if request.method == "GET":
                return httpx.Response(200, text=VERIFY_PAGE)
            form = self._form(request)
            if (
                form.get("code") == self.code
                and form.get("username") == self.student_id
                and form.get("password") == self.password
            ):
                self.pending.discard(sess)
                self.live.add(sess)
                return httpx.Response(302, headers={"location": "/index.php"})
            return httpx.Response(200, text=VERIFY_PAGE + "<p>Invalid verification code</p>")

        if path == "/index.php":
            return httpx.Response(200, text=HOME_PAGE if sess in self.live else LOGIN_PAGE)

        return httpx.Response(404)
