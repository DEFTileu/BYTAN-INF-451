"""A fake SDU Platform for the SDU tests: one httpx.MockTransport handler, no real network."""

import time
from dataclasses import replace
from urllib.parse import parse_qs, unquote, urlparse

import httpx
import jwt
import pytest

from bytan import config, sdu_live, sdu_platform
from bytan.routes import sdu as sdu_route

SDU_EMAIL = "210101001@stu.sdu.edu.kz"
TOKEN_EXP = int(time.time()) + 7200
TOKEN = jwt.encode({"exp": TOKEN_EXP}, "not-the-sdu-secret-0123456789abcdef", algorithm="HS256")

ROWS = [
    {"course_code": "MAT 161", "course_name": "Calculus", "credits": 5, "course_type": "mandatory",
     "semester": 1, "grade": "B", "passed": True},
    {"course_code": "INF 271", "course_name": "PMIS", "credits": 5, "course_type": "mandatory",
     "semester": 2, "grade": "F", "passed": False},
    {"course_code": "INF 281", "course_name": "Running now", "credits": 5, "course_type": "mandatory",
     "semester": 3, "grade": "IP", "passed": False},
    {"course_code": "INF 351", "course_name": "Databases", "credits": 5, "course_type": "mandatory",
     "semester": 4, "grade": None, "sections_action": {"endpoint": "/api/courses/sections/INF%20351"}},
    {"course_code": "CSC 201", "course_name": "Algorithms", "credits": 6, "course_type": "elective",
     "semester": 4, "grade": None, "ects": 8, "requisites": "Calculus",
     "sections_action": {"endpoint": "/api/courses/sections/CSC%20201"}},
    {"course_code": "INF 3XX", "course_name": "Elective group", "credits": 5, "course_type": "elective",
     "semester": 4, "grade": None, "elective_action": {"endpoint": "/x"}},
    {"course_code": "HUM 1XX", "course_name": "Humanities elective", "credits": 3, "ects": 5,
     "course_type": "elective", "semester": 2, "grade": "A-", "passed": True, "selected_course_code": "HUM 105"},
]
SECTIONS = {
    "INF 351": {"courses": [{
        "id": "1", "code": "INF 351", "section": "01", "type": "N", "teacher": {"full_name": "S. Nurlan"},
        "quota": 90, "stud_count": 61, "schedule": "2.10:30,2.11:30",
        "labs": [{"id": "2", "code": "INF 351", "section": "01", "type": "P", "teacher": None, "quota": 30,
                  "stud_count": 29, "schedule": "3.13:30,3.14:30"}],
    }]},
    "CSC 201": {"courses": [{"id": "3", "code": "CSC 201", "section": "02", "type": "N", "teacher_name": "A. Kim",
                             "quota": 40, "stud_count": 40, "schedule": "-", "labs": []}]},
}


class FakeSdu:
    def __init__(self):
        self.calls: list[str] = []
        self.requests: list[tuple[str, dict[str, str]]] = []  # (decoded path, query) of every data call
        self.rows = ROWS
        self.sections = SECTIONS  # by course code, or by (course code, prog_code) for one program's answer
        # elective code -> the option list, an int status to fail with, or {muf_sq_id: option list} for one per slot
        self.electives: dict[str, object] = {}
        self.challenge: str | None = None
        self.reject = False  # answer every data call with 401
        self.email = SDU_EMAIL.upper()
        self.token_forms: list[dict] = []
        self.transcript_down = False  # the transcript endpoint answers 502
        self.sections_down: set[str] = set()  # course codes whose sections answer 502

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = unquote(request.url.path)
        self.calls.append(path)
        self.requests.append((path, dict(request.url.params)))
        if path == "/oauth/token":
            form = parse_qs(request.content.decode())
            self.token_forms.append(form)
            assert form["code"] == ["sdu-code"]
            if sdu_platform.challenge_for(form["code_verifier"][0]) != self.challenge:
                return httpx.Response(400, json={"error": "invalid_grant"})
            return httpx.Response(200, json={"access_token": TOKEN})
        if self.reject or request.headers.get("Authorization") != f"Bearer {TOKEN}":
            return httpx.Response(401)
        if path == "/auth/me":
            return httpx.Response(200, json={"student_id": "210101001", "fullname": "Aigerim Test Student",
                                             "email": self.email})
        if path == "/api/sdu/profile":
            return httpx.Response(200, json={"program": "Information Systems"})
        if path == "/api/integrations/v1/transcript" and self.transcript_down:
            return httpx.Response(502)
        if path == "/api/integrations/v1/transcript":
            return httpx.Response(200, json={"courses": [
                {"course_code": "MAT161", "course_name": "Calculus", "letter_grade": "B", "passed": True, "credits": 5},
                {"course_code": "INF271", "course_name": "PMIS", "letter_grade": "F", "passed": False, "credits": 5},
            ]})
        if path == "/api/student-courses":
            return httpx.Response(200, json={"courses": self.rows})
        if path.startswith("/api/courses/sections/") and path.rsplit("/", 1)[1] in self.sections_down:
            return httpx.Response(502)
        if path.startswith("/api/courses/sections/"):
            code = path.rsplit("/", 1)[1]
            found = self.sections.get((code, request.url.params.get("prog_code"))) or self.sections.get(code)
            return httpx.Response(200, json=found) if found else httpx.Response(404)
        if path.startswith("/api/courses/electives/"):
            found = self.electives.get(path.rsplit("/", 1)[1])
            if isinstance(found, dict):
                found = found.get(request.url.params.get("muf_sq_id"))
            if isinstance(found, int):
                return httpx.Response(found)
            return httpx.Response(200, json=found) if found is not None else httpx.Response(404)
        return httpx.Response(404)


@pytest.fixture(autouse=True)
def _fresh_cache():
    sdu_live.clear_caches()


@pytest.fixture
def sdu(monkeypatch):
    """SDU sign-in configured and answered by FakeSdu."""
    fake = FakeSdu()
    cfg = replace(config.settings(), sdu_client_id="bytan-client", sdu_client_secret="shh",
                  sdu_redirect_url="https://bytan.test/api/auth/sdu/callback")
    monkeypatch.setattr(sdu_platform, "settings", lambda: cfg)
    monkeypatch.setattr(sdu_route, "settings", lambda: cfg)
    monkeypatch.setattr(sdu_platform, "transport", httpx.MockTransport(fake))
    return fake


def start(client, fake: FakeSdu):
    response = client.get("/api/auth/sdu/start", follow_redirects=False)
    assert response.status_code == 302
    query = parse_qs(urlparse(response.headers["location"]).query)
    fake.challenge = query["code_challenge"][0]
    return response, query["state"][0]


def callback(client, state: str, **kwargs):
    params = {"code": "sdu-code", "state": state, **kwargs.pop("params", {})}
    return client.get("/api/auth/sdu/callback", params=params, follow_redirects=False, **kwargs)


def sign_in(client, fake: FakeSdu):
    _, state = start(client, fake)
    response = callback(client, state)
    assert response.headers["location"] == "/"
    return response
