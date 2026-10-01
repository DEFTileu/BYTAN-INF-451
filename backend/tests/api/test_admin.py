"""BYTAN-77: an admin opens or closes SDU sign-in without a redeploy. SDU Platform is a mock."""

from __future__ import annotations

from urllib.parse import parse_qs, urlsplit

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import delete
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import (
    get_data_source_ceiling,
    get_sdu_platform_http,
    get_sdu_settings,
)
from app.core.config import Settings
from app.core.session import SESSION_COOKIE_NAME
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.app_setting import AppSettingModel
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.services.admin import AdminPolicy
from app.services.app_settings import AppSettingsStore
from tests.accounts import DEFAULT_TEST_PW, create_account_for_client
from tests.fake_sdu_platform import (
    FAKE_BASE_URL,
    FAKE_CLIENT_ID,
    FAKE_REDIRECT_URI,
    FakePlatform,
    authorize_params,
)

KEY = Fernet.generate_key().decode()
ADMIN_ID = "000000001"
OTHER_ADMIN_ID = "000000002"
STUDENT_ID = "000000003"
START = "/api/v1/auth/sdu-platform/start"
CALLBACK = "/api/v1/auth/sdu-platform/callback"


def _settings(**overrides) -> Settings:
    values = {
        "sdu_session_key": KEY,
        "bytan_data_source": "live",
        "sdu_platform_base_url": FAKE_BASE_URL,
        "sdu_platform_client_id": FAKE_CLIENT_ID,
        "sdu_platform_redirect_uri": FAKE_REDIRECT_URI,
        "bytan_admin_student_ids": f" {ADMIN_ID} , {OTHER_ADMIN_ID},",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.fixture(autouse=True)
def _default_toggle(test_db_engine):
    """The database is shared across tests; every test starts from "no row" = closed."""

    with sessionmaker(bind=test_db_engine)() as db:
        db.execute(delete(AppSettingModel))
        db.commit()


@pytest.fixture
def deployment(client):
    """``install(provider, ceiling, **settings)`` swaps the provider and the settings the app sees."""

    def install(provider: FakePlatform, ceiling: str = "live", **overrides) -> Settings:
        settings = _settings(**overrides)
        fastapi_app.dependency_overrides[get_sdu_settings] = lambda: settings
        fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: ceiling
        fastapi_app.dependency_overrides[get_sdu_platform_http] = lambda: (
            SduPlatformHttp.from_settings(settings, provider.transport())
        )
        return settings

    yield install
    for dep in (get_sdu_settings, get_data_source_ceiling, get_sdu_platform_http):
        fastapi_app.dependency_overrides.pop(dep, None)


def _sdu_sign_in(client, provider):
    """The OAuth round trip; returns the callback redirect (``/`` on success, else ``/login``)."""

    started = client.get(START, follow_redirects=False)
    assert started.status_code == 302
    params = authorize_params(started.headers["location"])
    return client.get(
        CALLBACK,
        params={"code": provider.issue_code(params), "state": params["state"]},
        follow_redirects=False,
    )


def _reason(response) -> str:
    return parse_qs(urlsplit(response.headers["location"]).query)["reason"][0]


def _toggle(client, is_open):
    return client.put("/api/v1/admin/settings", json={"sdu_sign_in_open": is_open})


def _as_admin(client, deployment):
    provider = FakePlatform(ADMIN_ID)
    deployment(provider)
    client.post("/api/v1/auth/logout")
    response = _sdu_sign_in(client, provider)
    assert response.headers["location"].endswith("/")
    assert "reason" not in response.headers["location"]
    return response


def _as_student(deployment, **overrides):
    provider = FakePlatform(STUDENT_ID)
    deployment(provider, **overrides)
    return provider


def test_scenario_1_closed_by_default_refuses_a_student(client, deployment, test_db_engine):
    provider = _as_student(deployment)

    response = _sdu_sign_in(client, provider)

    assert _reason(response) == "sdu_sign_in_closed"
    assert SESSION_COOKIE_NAME not in client.cookies


def test_scenario_2_an_admin_signs_in_while_the_toggle_is_closed(client, deployment):
    _as_admin(client, deployment)

    assert client.get("/api/v1/auth/me").json()["is_admin"] is True
    assert client.get("/api/v1/admin/settings").json()["sdu_sign_in_open"] is False


def test_scenario_3_the_toggle_is_read_per_request_with_no_restart(client, deployment):
    _as_admin(client, deployment)
    assert _toggle(client, True).json()["sdu_sign_in_open"] is True
    client.post("/api/v1/auth/logout")

    opened = _sdu_sign_in(client, _as_student(deployment))

    assert "reason" not in opened.headers["location"]
    assert client.get("/api/v1/auth/me").json()["is_admin"] is False

    _as_admin(client, deployment)
    assert _toggle(client, False).json()["sdu_sign_in_open"] is False
    client.post("/api/v1/auth/logout")

    closed = _sdu_sign_in(client, _as_student(deployment))

    assert _reason(closed) == "sdu_sign_in_closed"


def test_scenario_4_anonymous_gets_401(client, deployment):
    _as_student(deployment)

    for response in (
        client.get("/api/v1/admin/settings"),
        client.put("/api/v1/admin/settings", json={"sdu_sign_in_open": True}),
    ):
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "not_authenticated"


def test_scenario_4_a_local_account_gets_403(client, deployment):
    _as_student(deployment)
    email = f"{ADMIN_ID}-local@sdu.edu.kz"
    create_account_for_client(client, email)
    client.post("/api/v1/auth/login", json={"email": email, "password": DEFAULT_TEST_PW})

    for response in (
        client.get("/api/v1/admin/settings"),
        client.put("/api/v1/admin/settings", json={"sdu_sign_in_open": True}),
    ):
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "admin_required"
    assert client.get("/api/v1/auth/me").json()["is_admin"] is False


def test_scenario_4_a_non_listed_sdu_student_gets_403_and_changes_nothing(
    client, deployment, test_db_engine
):
    provider = _as_student(deployment)
    with sessionmaker(bind=test_db_engine)() as db:
        AppSettingsStore(db).set_sdu_sign_in_open(True)
    assert "reason" not in _sdu_sign_in(client, provider).headers["location"]

    assert client.get("/api/v1/admin/settings").status_code == 403
    assert _toggle(client, False).status_code == 403
    assert client.get("/api/v1/auth/me").json()["is_admin"] is False
    with sessionmaker(bind=test_db_engine)() as db:
        assert AppSettingsStore(db).sdu_sign_in_open() is True


def test_an_empty_admin_list_means_nobody_is_admin(client, deployment, test_db_engine):
    provider = FakePlatform(ADMIN_ID)
    deployment(provider, bytan_admin_student_ids="")
    with sessionmaker(bind=test_db_engine)() as db:
        AppSettingsStore(db).set_sdu_sign_in_open(True)

    assert "reason" not in _sdu_sign_in(client, provider).headers["location"]
    assert client.get("/api/v1/auth/me").json()["is_admin"] is False
    assert client.get("/api/v1/admin/settings").status_code == 403


def test_scenario_5_a_fixture_deployment_is_reported_to_the_admin(client, deployment):
    _as_admin(client, deployment)
    deployment(FakePlatform(ADMIN_ID), ceiling="fixture", sdu_session_key="")

    response = client.get("/api/v1/admin/settings")

    assert response.json() == {
        "sdu_sign_in_open": False,
        "data_source": "fixture",
        "sdu_key_configured": False,
    }


def test_the_key_status_never_reveals_the_key(client, deployment):
    _as_admin(client, deployment)

    response = client.get("/api/v1/admin/settings")

    assert response.json()["sdu_key_configured"] is True
    assert response.json()["data_source"] == "live"
    assert KEY not in response.text


def test_the_fixture_ceiling_takes_precedence_over_the_toggle(client, deployment):
    provider = FakePlatform(STUDENT_ID)
    deployment(provider, ceiling="fixture")

    response = client.get(START, follow_redirects=False)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "sdu_platform_unavailable"
    assert provider.requests == []


def test_put_requires_the_toggle_field(client, deployment):
    _as_admin(client, deployment)

    assert client.put("/api/v1/admin/settings", json={}).status_code == 422


@pytest.mark.parametrize(
    "number,auth_method,expected",
    [
        (ADMIN_ID, AuthMethod.SDU.value, True),
        (ADMIN_ID, AuthMethod.LOCAL.value, False),
        (STUDENT_ID, AuthMethod.SDU.value, False),
        (None, AuthMethod.SDU.value, False),
    ],
)
def test_is_admin_needs_an_sdu_account_whose_student_number_is_listed(
    number, auth_method, expected
):
    account = AccountModel(
        id=new_account_id(),
        email=f"{ADMIN_ID}@stu.sdu.edu.kz",
        sdu_student_number=number,
        password_hash=None,
        auth_method=auth_method,
    )

    assert AdminPolicy(_settings()).is_admin(account) is expected


def test_an_admin_with_a_sdu_edu_kz_address_is_still_an_admin():
    account = AccountModel(
        id=new_account_id(),
        email="fake.admin@sdu.edu.kz",
        sdu_student_number=ADMIN_ID,
        password_hash=None,
        auth_method=AuthMethod.SDU.value,
    )

    assert AdminPolicy(_settings()).is_admin(account) is True
