from dataclasses import replace
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from sqlalchemy import select

from bytan import config, sdu_platform
from bytan.db import Account, SessionLocal
from bytan.routes import sdu as sdu_route

SDU_EMAIL = "210101001@stu.sdu.edu.kz"
_challenge: dict[str, str] = {}  # set by the authorize redirect, checked against the token request
_email_now = {"value": SDU_EMAIL.upper()}


def _sdu_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/oauth/token":
        form = parse_qs(request.content.decode())
        assert form["code"] == ["sdu-code"]
        assert sdu_platform.challenge_for(form["code_verifier"][0]) == _challenge["value"]
        return httpx.Response(200, json={"access_token": "token-123"})
    if path == "/auth/me":
        assert request.headers["Authorization"] == "Bearer token-123"
        return httpx.Response(
            200,
            json={"student_id": "210101001", "fullname": "Aigerim Test Student", "email": _email_now["value"]},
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
    _challenge.clear()
    _email_now["value"] = SDU_EMAIL.upper()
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
    query = parse_qs(urlparse(response.headers["location"]).query)
    assert query["code_challenge_method"] == ["S256"]
    _challenge["value"] = query["code_challenge"][0]
    return response, query["state"][0]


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
    verifier_cookie = next(c for c in response.headers.get_list("set-cookie") if "bytan_sdu_verifier=" in c)
    assert "httponly" in verifier_cookie.lower()
    assert "path=/api/auth/sdu" in verifier_cookie.lower()
    verifier = verifier_cookie.split("bytan_sdu_verifier=")[1].split(";")[0]
    assert len(verifier) >= 43
    assert sdu_platform.challenge_for(verifier) == query["code_challenge"][0]
    assert "=" not in query["code_challenge"][0]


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


def test_same_student_number_signs_into_the_same_account_after_an_email_change(client, sdu_on):
    for _ in range(2):
        _, state = _start(client)
        response = client.get(
            "/api/auth/sdu/callback", params={"code": "sdu-code", "state": state}, follow_redirects=False
        )
        assert response.headers["location"] == "/"
        _email_now["value"] = "new.address@stu.sdu.edu.kz"
    with SessionLocal() as db:
        accounts = db.scalars(select(Account).where(Account.sdu_id == "210101001")).all()
        assert len(accounts) == 1
        assert accounts[0].email == SDU_EMAIL


def test_second_sign_in_refreshes_transcript_and_keeps_study_plan(client, sdu_on):
    _, state = _start(client)
    client.get("/api/auth/sdu/callback", params={"code": "sdu-code", "state": state}, follow_redirects=False)
    with SessionLocal() as db:
        account = db.scalar(select(Account).where(Account.sdu_id == "210101001"))
        account.transcript = []
        account.study_plan = ["MY-PLAN"]
        db.commit()
    _, state = _start(client)
    client.get("/api/auth/sdu/callback", params={"code": "sdu-code", "state": state}, follow_redirects=False)
    with SessionLocal() as db:
        account = db.scalar(select(Account).where(Account.sdu_id == "210101001"))
        assert len(account.transcript) == 2
        assert account.study_plan == ["MY-PLAN"]
