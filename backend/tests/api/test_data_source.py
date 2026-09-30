"""BYTAN-49 piece 1: the data source is resolved per request from the authenticated account.

QA scenarios covered here: the own-account door reads fixtures end to end (1), and the ceiling
decides whether an ``sdu`` account is refused (5) or reads the portal / is told to sign in again.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote_plus

import httpx
import pytest
from cryptography.fernet import Fernet
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import (
    get_data_source_ceiling,
    get_portal_http,
    get_sdu_settings,
)
from app.core.config import Settings
from app.core.session import SESSION_COOKIE_NAME, create_session_token
from app.core.session_crypto import SessionCipher
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.portal import PortalSessionModel
from app.repositories.sdu.portal.http import PortalHttp
from tests.repositories.sdu.portal.fakes import (
    COURSE_REG_PAGE,
    LOGIN_PAGE,
    curriculum_html,
    search_response,
)

#: Every route that reads catalog or student data, as (method, path, kwargs).
DATA_ROUTES = [
    ("get", "/api/v1/courses", {}),
    ("get", "/api/v1/courses/INF451", {}),
    ("post", "/api/v1/timetable/conflicts", {"json": {"section_ids": []}}),
    ("get", "/api/v1/profile", {}),
    ("get", "/api/v1/recommendations", {}),
]


def _make_account(engine, auth_method: AuthMethod, password_hash=None) -> str:
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)
    account_id = new_account_id()
    with factory() as session:
        session.add(
            AccountModel(
                id=account_id,
                email=f"{account_id}@sdu.edu.kz",
                password_hash=password_hash,
                auth_method=auth_method.value,
            )
        )
        session.commit()
    return account_id


def _sign_in_cookie(client, account_id: str) -> None:
    client.cookies.set(SESSION_COOKIE_NAME, create_session_token(account_id))


@pytest.fixture
def ceiling():
    def _set(value: str) -> None:
        fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: value

    yield _set
    fastapi_app.dependency_overrides.pop(get_data_source_ceiling, None)


@pytest.mark.parametrize("value", ["fixture", "live"])
def test_local_account_reads_fixtures_under_either_ceiling(client, test_db_engine, ceiling, value):
    ceiling(value)
    client.post(
        "/api/v1/auth/register",
        json={"email": f"local.{value}@sdu.edu.kz", "password": "correct-horse"},
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": f"local.{value}@sdu.edu.kz", "password": "correct-horse"},
        ).status_code
        == 200
    )

    courses = client.get("/api/v1/courses", params={"limit": 3})
    profile = client.get("/api/v1/profile")

    assert courses.status_code == 200
    assert courses.json()["total"] > 0
    assert profile.status_code == 200


def test_anonymous_request_still_reads_fixtures_under_live(client, ceiling):
    ceiling("live")

    assert client.get("/api/v1/courses").status_code == 200


@pytest.mark.parametrize("method,path,kwargs", DATA_ROUTES)
def test_sdu_account_is_rejected_under_the_fixture_ceiling(
    client, test_db_engine, ceiling, method, path, kwargs
):
    ceiling("fixture")
    _sign_in_cookie(client, _make_account(test_db_engine, AuthMethod.SDU))

    response = getattr(client, method)(path, **kwargs)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "sdu_source_disabled"


@pytest.fixture
def portal():
    """The SDU portal over HTTP: settings with a session key, and a mock portal behind PortalHttp."""

    key = Fernet.generate_key().decode()
    state = {"requests": [], "expired": False, "down": False}

    def handle(request: httpx.Request) -> httpx.Response:
        state["requests"].append(request)
        if state["down"]:
            raise httpx.ConnectTimeout("down", request=request)
        if state["expired"]:
            return httpx.Response(200, text=LOGIN_PAGE)
        if request.method == "GET":
            return httpx.Response(200, text="\ufeff" + COURSE_REG_PAGE)
        form = dict(pair.split("=", 1) for pair in request.content.decode().split("&"))
        if form["action"] == "ShowSearchTypesChanged":
            body = json.dumps({"CODE": "1", "DATA": curriculum_html()})
            return httpx.Response(200, text="\ufeff" + body)
        code = unquote_plus(form["dk"])
        return httpx.Response(
            200, text=search_response(code, "11" if code.endswith("202") else "12")
        )

    settings = Settings(_env_file=None, sdu_session_key=key)
    fastapi_app.dependency_overrides[get_sdu_settings] = lambda: settings
    fastapi_app.dependency_overrides[get_portal_http] = lambda: PortalHttp.from_settings(
        settings, httpx.MockTransport(handle)
    )
    state["key"] = key
    yield state
    fastapi_app.dependency_overrides.pop(get_sdu_settings, None)
    fastapi_app.dependency_overrides.pop(get_portal_http, None)


def _sdu_account_with_session(engine, key: str, expires_in: timedelta) -> str:
    account_id = _make_account(engine, AuthMethod.SDU)
    factory = sessionmaker(bind=engine, expire_on_commit=False, future=True)
    with factory() as session:
        session.add(
            PortalSessionModel(
                account_id=account_id,
                encrypted_phpsessid=SessionCipher(key).encrypt("sess"),
                expires_at=datetime.now(timezone.utc) + expires_in,
            )
        )
        session.commit()
    return account_id


@pytest.mark.parametrize("method,path,kwargs", DATA_ROUTES)
def test_sdu_account_with_an_expired_session_is_told_to_sign_in_without_a_portal_call(
    client, test_db_engine, ceiling, portal, method, path, kwargs
):
    ceiling("live")
    account_id = _sdu_account_with_session(test_db_engine, portal["key"], timedelta(hours=-1))
    _sign_in_cookie(client, account_id)

    response = getattr(client, method)(path, **kwargs)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"
    assert portal["requests"] == []


def test_sdu_account_with_a_live_session_sees_portal_data_then_401_once_it_expires(
    client, test_db_engine, ceiling, portal
):
    ceiling("live")
    account_id = _sdu_account_with_session(test_db_engine, portal["key"], timedelta(hours=1))
    _sign_in_cookie(client, account_id)

    courses = client.get("/api/v1/courses", params={"limit": 100})
    profile = client.get("/api/v1/profile")

    assert courses.status_code == 200
    assert {item["code"] for item in courses.json()["items"]} == {
        "ZZZ101",
        "ZZZ102",
        "ZZZ201",
        "ZZZ202",
        "ZZZ203",
        "ZZZ301",
    }
    assert profile.status_code == 200
    assert profile.json()["credit_limit"] is None
    assert {item["code"] for item in profile.json()["completed"]} == {"ZZZ101", "ZZZ102", "ZZZ201"}
    assert all(request.headers["cookie"] == "PHPSESSID=sess" for request in portal["requests"])

    factory = sessionmaker(bind=test_db_engine, expire_on_commit=False, future=True)
    with factory() as session:
        row = session.query(PortalSessionModel).filter_by(account_id=account_id).one()
        row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        session.commit()
    sent = len(portal["requests"])

    expired = client.get("/api/v1/courses")

    assert expired.status_code == 401
    assert expired.json()["error"]["code"] == "sdu_session_expired"
    assert len(portal["requests"]) == sent


def test_a_portal_session_the_portal_rejects_is_401_not_fixture_data(
    client, test_db_engine, ceiling, portal
):
    ceiling("live")
    _sign_in_cookie(
        client, _sdu_account_with_session(test_db_engine, portal["key"], timedelta(hours=1))
    )
    portal["expired"] = True

    response = client.get("/api/v1/courses")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"


def test_unreachable_portal_is_503_data_unavailable(client, test_db_engine, ceiling, portal):
    ceiling("live")
    _sign_in_cookie(
        client, _sdu_account_with_session(test_db_engine, portal["key"], timedelta(hours=1))
    )
    portal["down"] = True

    response = client.get("/api/v1/courses")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "data_unavailable"


def test_sdu_account_without_a_password_cannot_use_the_local_door(client, test_db_engine):
    account_id = _make_account(test_db_engine, AuthMethod.SDU)
    email = f"{account_id}@sdu.edu.kz"

    for password in ("anything-at-all", ""):
        response = client.post("/api/v1/auth/login", json={"email": email, "password": password})
        assert response.status_code in (401, 422)
        if response.status_code == 401:
            assert response.json()["error"]["code"] == "invalid_credentials"


def test_password_change_on_an_sdu_account_is_refused_not_a_crash(client, test_db_engine):
    _sign_in_cookie(client, _make_account(test_db_engine, AuthMethod.SDU))

    response = client.put(
        "/api/v1/account/password",
        json={"current_password": "whatever-1", "new_password": "new-password-1"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"
