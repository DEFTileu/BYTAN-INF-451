"""POST /auth/register (BYTAN-12, reopened by BYTAN-83 only while no SDU door is available)."""

from __future__ import annotations

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, get_settings
from app.core.session import SESSION_COOKIE_NAME
from app.main import app as fastapi_app
from app.models.account import AccountModel
from tests.accounts import DEFAULT_TEST_PW

URL = "/api/v1/auth/register"


def _settings(**overrides) -> Settings:
    return Settings(_env_file=None, **overrides)


@pytest.fixture
def deployment():
    def _use(settings: Settings) -> None:
        fastapi_app.dependency_overrides[get_settings] = lambda: settings

    _use(_settings(bytan_data_source="fixture"))
    yield _use
    fastapi_app.dependency_overrides.pop(get_settings, None)


def _count(test_db_engine) -> int:
    with sessionmaker(bind=test_db_engine, future=True)() as session:
        return session.execute(select(func.count()).select_from(AccountModel)).scalar_one()


def _body(email: str, password: str = DEFAULT_TEST_PW) -> dict:
    return {"email": email, "password": password}


def test_register_creates_an_account_and_signs_it_in(client, deployment):
    response = client.post(URL, json=_body("new.student@sdu.edu.kz"))

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "new.student@sdu.edu.kz"
    assert body["is_admin"] is False
    assert "password" not in body
    assert "password_hash" not in body
    assert SESSION_COOKIE_NAME in response.cookies

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["id"] == body["id"]


def test_register_normalizes_email_case(client, deployment):
    response = client.post(URL, json=_body("Mixed.Case@sdu.edu.kz"))

    assert response.status_code == 201
    assert response.json()["email"] == "mixed.case@sdu.edu.kz"


def test_register_rejects_a_duplicate_email_regardless_of_case(client, deployment, test_db_engine):
    assert client.post(URL, json=_body("duplicate@sdu.edu.kz")).status_code == 201
    before = _count(test_db_engine)

    second = client.post(URL, json=_body("Duplicate@sdu.edu.kz"))

    assert second.status_code == 409
    assert second.json()["error"]["code"] == "email_already_registered"
    assert _count(test_db_engine) == before


def test_register_refuses_a_non_sdu_email(client, deployment):
    response = client.post(URL, json=_body("student@gmail.com"))

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert "sdu.edu.kz" in error["message"]


@pytest.mark.parametrize("password", ["short", "x" * 129])
def test_register_enforces_the_password_length_rules(client, deployment, password):
    response = client.post(URL, json=_body("password.rules@sdu.edu.kz", password))

    assert response.status_code == 422


def test_register_rejects_an_invalid_email(client, deployment):
    assert client.post(URL, json=_body("not-an-email")).status_code == 422


@pytest.mark.parametrize(
    "settings",
    [
        _settings(
            bytan_data_source="live",
            sdu_session_key=Fernet.generate_key().decode(),
            sdu_platform_client_id="fake-client",
        ),
    ],
    ids=["sdu_platform"],
)
def test_register_is_closed_while_sdu_platform_sign_in_is_available(
    client, deployment, test_db_engine, settings
):
    deployment(settings)
    before = _count(test_db_engine)

    response = client.post(URL, json=_body("closed.door@sdu.edu.kz"))

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "registration_closed"
    assert SESSION_COOKIE_NAME not in response.cookies
    assert _count(test_db_engine) == before


def test_register_is_open_when_sdu_platform_has_no_client_id(client, deployment):
    deployment(_settings(bytan_data_source="live", sdu_session_key=Fernet.generate_key().decode()))

    assert client.post(URL, json=_body("no.client@sdu.edu.kz")).status_code == 201


def test_register_is_open_when_live_has_no_session_key(client, deployment):
    deployment(_settings(bytan_data_source="live", sdu_session_key=""))

    assert client.post(URL, json=_body("no.key@sdu.edu.kz")).status_code == 201


def test_register_endpoint_declares_its_error_responses(client):
    operation = client.get("/openapi.json").json()["paths"][URL]["post"]

    assert operation["operationId"] == "register_account"
    assert {"400", "403", "409"} <= set(operation["responses"])
