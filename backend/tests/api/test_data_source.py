"""BYTAN-49 piece 1: the data source is resolved per request from the authenticated account.

QA scenarios covered here: the own-account door reads fixtures end to end (1), and the ceiling
decides whether an ``sdu`` account is refused (5) or reaches the explicit not-yet-available error.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from cryptography.fernet import Fernet
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import get_data_source_ceiling, get_sdu_settings
from app.core.config import Settings
from app.core.session import SESSION_COOKIE_NAME, create_session_token
from app.core.session_crypto import SessionCipher
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.portal import PortalSessionModel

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


@pytest.mark.parametrize("method,path,kwargs", DATA_ROUTES)
def test_sdu_account_under_live_fails_explicitly_instead_of_serving_fixtures(
    client, test_db_engine, ceiling, method, path, kwargs
):
    ceiling("live")
    key = Fernet.generate_key().decode()
    fastapi_app.dependency_overrides[get_sdu_settings] = lambda: Settings(
        _env_file=None, sdu_session_key=key
    )
    try:
        account_id = _make_account(test_db_engine, AuthMethod.SDU)
        factory = sessionmaker(bind=test_db_engine, expire_on_commit=False, future=True)
        with factory() as session:
            session.add(
                PortalSessionModel(
                    account_id=account_id,
                    encrypted_phpsessid=SessionCipher(key).encrypt("sess"),
                    expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
                )
            )
            session.commit()
        _sign_in_cookie(client, account_id)

        response = getattr(client, method)(path, **kwargs)
    finally:
        fastapi_app.dependency_overrides.pop(get_sdu_settings, None)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "sdu_source_unavailable"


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
