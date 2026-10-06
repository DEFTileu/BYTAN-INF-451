"""An invented SDU Platform, served through ``httpx.MockTransport``.

It mimics the parts of the provider BYTAN-78 relies on: PKCE-checked code exchange, ``/auth/me``
and the two read-only data routes. Every value is made up.
"""

from __future__ import annotations

import base64
import hashlib
import secrets
import time
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs

import httpx
import jwt

FAKE_CLIENT_ID = "fake-bytan-client"
FAKE_BASE_URL = "https://platform.invalid"
FAKE_REDIRECT_URI = "https://bytan.invalid/api/v1/auth/sdu-platform/callback"


def make_token(lifetime_seconds: int = 30 * 24 * 3600) -> str:
    claims = {"sub": "x", "exp": int(time.time()) + lifetime_seconds, "jti": secrets.token_hex(8)}
    return jwt.encode(
        claims, "unrelated-signing-value-for-tests-only-0123456789", algorithm="HS256"
    )


def course_row(code: str, **overrides: Any) -> Dict[str, Any]:
    row = {
        "id": 1,
        "semester": 1,
        "course_code": code,
        "course_name": f"Course {code}",
        "credits": 3,
        "ects": 5,
        "grade": None,
        "passed": False,
        "course_type": "mandatory",
        "elective_group": None,
        "selected_course_code": None,
        "elective_action": None,
        "sections_action": {"endpoint": "/x", "params": {}},
    }
    row.update(overrides)
    return row


def section_node(code: str, section: str, kind: str, **overrides: Any) -> Dict[str, Any]:
    node = {
        "idPk": None,
        "id": 1,
        "code": code,
        "section": section,
        "type": kind,
        "teacher": {"id": None, "full_name": "A. Teacher", "full_name_en": None},
        "teacher_name": "A. Teacher",
        "quota": 30,
        "studCount": 10,
        "stud_count": 10,
        "schedule": "Пн 09:00–09:50; Пн 10:00–10:50",
        "message": None,
        "room": None,
        "labs": [],
    }
    node.update(overrides)
    return node


class FakePlatform:
    def __init__(
        self,
        student_id: str = "fake001",
        email: Optional[str] = None,
        fullname: Optional[str] = "F N",
    ) -> None:
        self.student_id = student_id
        self.email = email
        self.fullname = fullname
        self.token = make_token()
        self.codes: Dict[str, str] = {}
        self.token_status = 200
        self.me_status = 200
        self.data_status = 200
        self.down = False
        self.profile_body: Any = {"program": "Information Systems", "status": "Active"}
        self.profile_status = 200
        self.courses_body: Any = {"courses": []}
        self.transcript_body: Any = {
            "semesters": [],
            "cumulative_gpa": None,
            "total_credits": 0,
            "passed_credits": 0,
        }
        self.sections_body: Dict[str, Any] = {}
        self.requests: List[httpx.Request] = []

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self._handle)

    def issue_code(self, authorize_params: Dict[str, str]) -> str:
        assert authorize_params["client_id"] == FAKE_CLIENT_ID
        assert authorize_params["scope"] == "data:read"
        assert authorize_params["code_challenge_method"] == "S256"
        code = secrets.token_urlsafe(16)
        self.codes[code] = authorize_params["code_challenge"]
        return code

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.down:
            raise httpx.ConnectError("down", request=request)
        path = request.url.path
        if path == "/oauth/token":
            return self._token(request)
        if request.headers.get("authorization") != f"Bearer {self.token}":
            return httpx.Response(401, json={"detail": "bad token"})
        if path == "/auth/me":
            if self.me_status != 200:
                return httpx.Response(self.me_status, json={})
            body = {"student_id": self.student_id, "fullname": self.fullname}
            if self.email is not None:
                body["email"] = self.email
            return httpx.Response(200, json=body)
        if self.data_status != 200:
            return httpx.Response(self.data_status, json={})
        if path == "/api/sdu/profile":
            if self.profile_status != 200:
                return httpx.Response(self.profile_status, json={})
            return httpx.Response(200, json=self.profile_body)
        if path == "/api/student-courses":
            return httpx.Response(200, json=self.courses_body)
        if path == "/api/analytics/transcript":
            return httpx.Response(200, json=self.transcript_body)
        prefix = "/api/courses/sections/"
        if path.startswith(prefix):
            code = path[len(prefix) :].replace("%20", " ")
            if code not in self.sections_body:
                return httpx.Response(422, json={"detail": "not available"})
            return httpx.Response(200, json=self.sections_body[code])
        return httpx.Response(404)

    def _token(self, request: httpx.Request) -> httpx.Response:
        if self.token_status != 200:
            return httpx.Response(self.token_status, json={"error": "invalid_grant"})
        form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
        challenge = self.codes.pop(form.get("code", ""), None)
        digest = hashlib.sha256(form.get("code_verifier", "").encode()).digest()
        expected = base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
        if (
            form.get("grant_type") != "authorization_code"
            or challenge != expected
            or form.get("client_id") != FAKE_CLIENT_ID
            or form.get("redirect_uri") != FAKE_REDIRECT_URI
        ):
            return httpx.Response(400, json={"error": "invalid_grant"})
        return httpx.Response(
            200, json={"access_token": self.token, "token_type": "bearer", "scope": "data:read"}
        )


def authorize_params(location: str) -> Optional[Dict[str, str]]:
    from urllib.parse import urlsplit

    parts = urlsplit(location)
    return {k: v[0] for k, v in parse_qs(parts.query).items()}
