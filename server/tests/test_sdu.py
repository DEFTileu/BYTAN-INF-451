from dataclasses import replace
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from sqlalchemy import select

from bytan import config, sdu_platform
from bytan.db import Account, SessionLocal
from bytan.routes import sdu as sdu_route

SDU_EMAIL = "210101001@stu.sdu.edu.kz"


def _sdu_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/oauth/token":
        assert b"code=sdu-code" in request.content
        return httpx.Response(200, json={"access_token": "token-123"})
    if path == "/auth/me":
        assert request.headers["Authorization"] == "Bearer token-123"
        return httpx.Response(
            200,
            json={"student_id": "210101001", "fullname": "Aigerim Test Student", "email": SDU_EMAIL.upper()},
        )
    if path == "/api/sdu/profile":
        return httpx.Response(200, json={"program": "Information Systems"})
    if path == "/api/integrations/v1/transcript":
        return httpx.Response(
            200,
            json={
                "courses": [
                    {"course_code": "MAT161", "course_name": "Calculus", "letter_grade": "B",
                     "passed": True, "credits": 5},
                    {"course_code": "INF271", "course_name": "PMIS", "letter_grade": "F",
                     "passed": False, "credits": 5},
                ]
            },
        )
    return httpx.Response(404)


@pytest.fixture
def sdu_on(monkeypatch):
    fake = replace(
        config.settings(),
        sdu_client_id="bytan-client",
        sdu_client_secret="shh",
        sdu_redirect_url="https://bytan.test/api/auth/sdu/callback",
    )
    monkeypatch.setattr(sdu_platform, "settings", lambda: fake)
    monkeypatch.setattr(sdu_route, "settings", lambda: fake)
    monkeypatch.setattr(sdu_platform, "transport", httpx.MockTransport(_sdu_handler))
    return fake


@pytest.fixture
def sdu_off(monkeypatch):
    fake = replace(config.settings(), sdu_client_id="")
    monkeypatch.setattr(sdu_route, "settings", lambda: fake)


def _start(client):
    response = client.get("/api/auth/sdu/start", follow_redirects=False)
    assert response.status_code == 302
    return response, parse_qs(urlparse(response.headers["location"]).query)["state"][0]


def test_start_is_404_when_not_configured(client, sdu_off):
    response = client.get("/api/auth/sdu/start", follow_redirects=False)
    assert response.status_code == 404
    assert response.json()["error"] == "not_configured"


def test_start_redirects_to_sdu_with_state_cookie(client, sdu_on):
    response, state = _start(client)
    location = urlparse(response.headers["location"])
    assert location.netloc == urlparse(sdu_platform.BASE_URL).netloc
    assert location.path == "/oauth/authorize"
    query = parse_qs(location.query)
    assert query["client_id"] == ["bytan-client"]
    assert query["scope"] == ["data:read"]
    assert query["response_type"] == ["code"]
    cookie = response.headers["set-cookie"]
    assert f"bytan_sdu_state={state}" in cookie
    assert "httponly" in cookie.lower()
    assert len(state) >= 32


def test_callback_with_wrong_state_goes_back_to_login(client, sdu_on):
    _start(client)
    response = client.get(
        "/api/auth/sdu/callback", params={"code": "sdu-code", "state": "not-the-state"}, follow_redirects=False
    )
    assert response.status_code == 302
    assert response.headers["location"] == "/login?error=sdu"


def test_callback_after_access_denied_goes_back_to_login(client, sdu_on):
    _, state = _start(client)
    response = client.get(
        "/api/auth/sdu/callback", params={"error": "access_denied", "state": state}, follow_redirects=False
    )
    assert response.headers["location"] == "/login?error=sdu"


def test_callback_imports_sdu_account_and_signs_in(client, sdu_on):
    _, state = _start(client)
    response = client.get(
        "/api/auth/sdu/callback", params={"code": "sdu-code", "state": state}, follow_redirects=False
    )
    assert response.status_code == 302
    assert response.headers["location"] == "/"

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    body = me.json()
    assert body["email"] == SDU_EMAIL
    assert body["source"] == "sdu"
    assert (body["first_name"], body["last_name"]) == ("Aigerim", "Test Student")
    assert body["program"] == "Information Systems"
    assert body["synced_at"] is not None

    with SessionLocal() as db:
        account = db.scalar(select(Account).where(Account.email == SDU_EMAIL))
        assert [row["code"] for row in account.transcript] == ["MAT161", "INF271"]
        assert account.transcript[1]["passed"] is False
        assert account.study_plan  # seeded from the demo student


def test_callback_refuses_a_password_account_on_the_same_address(client, sdu_on):
    with SessionLocal() as db:
        db.add(Account(email=SDU_EMAIL, source="email"))
        db.commit()
    _, state = _start(client)
    response = client.get(
        "/api/auth/sdu/callback", params={"code": "sdu-code", "state": state}, follow_redirects=False
    )
    assert response.headers["location"] == "/login?error=sdu"
    assert client.get("/api/auth/me").status_code == 401
