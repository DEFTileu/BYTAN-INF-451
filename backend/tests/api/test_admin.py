"""BYTAN-77: an admin opens or closes SDU sign-in without a redeploy. The portal is a mock."""

from __future__ import annotations

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import delete
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import get_data_source_ceiling, get_sdu_settings
from app.api.dependencies.sdu import get_portal_http
from app.core.config import Settings
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.app_setting import AppSettingModel
from app.repositories.sdu.portal.http import PortalHttp
from app.services.admin import AdminPolicy
from app.services.app_settings import AppSettingsStore
from tests.accounts import DEFAULT_TEST_PW, create_account_for_client

from ..repositories.sdu.portal.fake_portal import FakePortal

PASSWORD = "S3cret-portal-pw!"
KEY = Fernet.generate_key().decode()
ADMIN_ID = "000000001"
OTHER_ADMIN_ID = "000000002"
STUDENT_ID = "000000003"
VERIFY_BODY = {
    "challenge_id": "x",
    "student_id": STUDENT_ID,
    "password": PASSWORD,
    "code": "123456",
}


def _settings(**overrides) -> Settings:
    values = {
        "sdu_session_key": KEY,
        "bytan_data_source": "live",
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
    """``install(portal, ceiling, **settings)`` swaps the portal and the settings the app sees."""

    def install(portal: FakePortal, ceiling: str = "live", **overrides) -> Settings:
        settings = _settings(**overrides)
        fastapi_app.dependency_overrides[get_sdu_settings] = lambda: settings
        fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: ceiling
        fastapi_app.dependency_overrides[get_portal_http] = lambda: PortalHttp.from_settings(
            settings, portal.transport()
        )
        return settings

    yield install
    for dep in (get_sdu_settings, get_data_source_ceiling, get_portal_http):
        fastapi_app.dependency_overrides.pop(dep, None)


def _sdu_sign_in(client, student_id):
    return client.post(
        "/api/v1/auth/sdu/login", json={"student_id": student_id, "password": PASSWORD}
    )


def _toggle(client, is_open):
    return client.put("/api/v1/admin/settings", json={"sdu_sign_in_open": is_open})


def _as_admin(client, deployment):
    deployment(FakePortal(ADMIN_ID, PASSWORD))
    client.post("/api/v1/auth/logout")
    response = _sdu_sign_in(client, ADMIN_ID)
    assert response.status_code == 200
    return response


def _as_student_portal(deployment, **kwargs):
    portal = FakePortal(STUDENT_ID, PASSWORD, **kwargs)
    deployment(portal)
    return portal


def test_scenario_1_closed_by_default_refuses_a_student_before_any_portal_call(client, deployment):
    portal = _as_student_portal(deployment, twofa=True)

    login = _sdu_sign_in(client, STUDENT_ID)
    verify = client.post("/api/v1/auth/sdu/verify", json=VERIFY_BODY)

    for response in (login, verify):
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "sdu_sign_in_closed"
    assert portal.requests == []


def test_scenario_2_an_admin_signs_in_while_the_toggle_is_closed(client, deployment):
    response = _as_admin(client, deployment)

    assert response.json()["account"]["is_admin"] is True
    assert client.get("/api/v1/auth/me").json()["is_admin"] is True
    assert client.get("/api/v1/admin/settings").json()["sdu_sign_in_open"] is False


def test_scenario_3_the_toggle_is_read_per_request_with_no_restart(client, deployment):
    _as_admin(client, deployment)
    assert _toggle(client, True).json()["sdu_sign_in_open"] is True
    client.post("/api/v1/auth/logout")

    portal = _as_student_portal(deployment)
    opened = _sdu_sign_in(client, STUDENT_ID)

    assert opened.status_code == 200
    assert opened.json()["account"]["is_admin"] is False
    assert portal.requests

    _as_admin(client, deployment)
    assert _toggle(client, False).json()["sdu_sign_in_open"] is False
    client.post("/api/v1/auth/logout")

    portal = _as_student_portal(deployment)
    closed = _sdu_sign_in(client, STUDENT_ID)

    assert closed.status_code == 403
    assert closed.json()["error"]["code"] == "sdu_sign_in_closed"
    assert portal.requests == []


def test_scenario_4_anonymous_gets_401(client, deployment):
    _as_student_portal(deployment)

    for response in (
        client.get("/api/v1/admin/settings"),
        client.put("/api/v1/admin/settings", json={"sdu_sign_in_open": True}),
    ):
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "not_authenticated"


def test_scenario_4_a_local_account_gets_403(client, deployment):
    _as_student_portal(deployment)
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
    _as_student_portal(deployment)
    with sessionmaker(bind=test_db_engine)() as db:
        AppSettingsStore(db).set_sdu_sign_in_open(True)
    assert _sdu_sign_in(client, STUDENT_ID).status_code == 200

    assert client.get("/api/v1/admin/settings").status_code == 403
    assert _toggle(client, False).status_code == 403
    assert client.get("/api/v1/auth/me").json()["is_admin"] is False
    with sessionmaker(bind=test_db_engine)() as db:
        assert AppSettingsStore(db).sdu_sign_in_open() is True


def test_an_empty_admin_list_means_nobody_is_admin(client, deployment, test_db_engine):
    deployment(FakePortal(ADMIN_ID, PASSWORD), bytan_admin_student_ids="")
    with sessionmaker(bind=test_db_engine)() as db:
        AppSettingsStore(db).set_sdu_sign_in_open(True)

    assert _sdu_sign_in(client, ADMIN_ID).status_code == 200
    assert client.get("/api/v1/auth/me").json()["is_admin"] is False
    assert client.get("/api/v1/admin/settings").status_code == 403


def test_scenario_5_a_fixture_deployment_is_reported_to_the_admin(client, deployment):
    _as_admin(client, deployment)
    deployment(FakePortal(ADMIN_ID, PASSWORD), ceiling="fixture", sdu_session_key="")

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


def test_the_fixture_ceiling_takes_precedence_over_the_toggle(client, deployment, test_db_engine):
    portal = FakePortal(STUDENT_ID, PASSWORD)
    deployment(portal, ceiling="fixture")

    response = _sdu_sign_in(client, STUDENT_ID)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "sdu_source_disabled"
    assert portal.requests == []


def test_put_requires_the_toggle_field(client, deployment):
    _as_admin(client, deployment)

    assert client.put("/api/v1/admin/settings", json={}).status_code == 422


@pytest.mark.parametrize(
    "email,auth_method,expected",
    [
        (f"{ADMIN_ID}@stu.sdu.edu.kz", AuthMethod.SDU.value, True),
        (f"{ADMIN_ID}@stu.sdu.edu.kz", AuthMethod.LOCAL.value, False),
        (f"{STUDENT_ID}@stu.sdu.edu.kz", AuthMethod.SDU.value, False),
        (f"{ADMIN_ID}@sdu.edu.kz", AuthMethod.SDU.value, False),
    ],
)
def test_is_admin_needs_an_sdu_account_on_the_list(email, auth_method, expected):
    account = AccountModel(
        id=new_account_id(), email=email, password_hash=None, auth_method=auth_method
    )

    assert AdminPolicy(_settings()).is_admin(account) is expected
