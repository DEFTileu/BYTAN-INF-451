"""BYTAN-49 piece 1: the data source is resolved per request from the authenticated account.

QA scenarios covered here: the own-account door reads fixtures end to end (1), and the ceiling
decides whether an ``sdu`` account is refused (5) or is told to sign in again. Reading live data
through a stored token is covered in tests/repositories/test_sdu_platform_repository.py.
"""

from __future__ import annotations

import pytest
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import get_data_source_ceiling
from app.core.session import SESSION_COOKIE_NAME, create_session_token
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod, new_account_id
from tests.accounts import create_account_for_client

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
    create_account_for_client(client, f"local.{value}@sdu.edu.kz", "correct-horse")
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
def test_sdu_account_without_a_platform_token_is_told_to_sign_in_again(
    client, test_db_engine, ceiling, method, path, kwargs
):
    ceiling("live")
    _sign_in_cookie(client, _make_account(test_db_engine, AuthMethod.SDU))

    response = getattr(client, method)(path, **kwargs)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"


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
