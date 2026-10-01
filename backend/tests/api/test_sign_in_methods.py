"""GET /auth/methods (BYTAN-76): which sign-in doors this deployment offers."""

from __future__ import annotations

import pytest
from cryptography.fernet import Fernet

from app.core.config import Settings, get_settings
from app.main import app as fastapi_app
from app.services.sign_in_options import email_registration_available, sign_in_methods


def _settings(data_source: str, key: str) -> Settings:
    return Settings(bytan_data_source=data_source, sdu_session_key=key)


@pytest.mark.parametrize(
    "data_source,key,sdu_available",
    [
        ("fixture", "", False),
        ("fixture", Fernet.generate_key().decode(), False),
        ("live", Fernet.generate_key().decode(), True),
        ("live", "", False),
        ("live", "not-a-fernet-key", False),
    ],
)
def test_sign_in_methods_decision(data_source, key, sdu_available):
    methods = sign_in_methods(_settings(data_source, key))

    assert methods.sdu.available is sdu_available
    assert methods.email.available is True


@pytest.mark.parametrize(
    "data_source,key,sdu_available",
    [("fixture", "", False), ("live", Fernet.generate_key().decode(), True), ("live", "", False)],
)
def test_methods_endpoint_is_public_and_reports_the_deployment(
    client, data_source, key, sdu_available
):
    fastapi_app.dependency_overrides[get_settings] = lambda: _settings(data_source, key)
    try:
        response = client.get("/api/v1/auth/methods")
    finally:
        fastapi_app.dependency_overrides.pop(get_settings, None)

    assert response.status_code == 200
    assert response.json() == {
        "sdu": {"available": sdu_available},
        "sdu_platform": {"available": False},
        "email": {"available": True},
        "email_registration": {"available": not sdu_available},
    }


def test_methods_endpoint_has_a_stable_operation_id(client):
    schema = client.get("/openapi.json").json()

    assert schema["paths"]["/api/v1/auth/methods"]["get"]["operationId"] == "get_sign_in_methods"


@pytest.mark.parametrize(
    "data_source,key,client_id,available",
    [
        ("live", Fernet.generate_key().decode(), "fake-client", True),
        ("live", Fernet.generate_key().decode(), "", False),
        ("live", "", "fake-client", False),
        ("fixture", Fernet.generate_key().decode(), "fake-client", False),
    ],
)
def test_sdu_platform_needs_live_a_key_and_a_client_id(data_source, key, client_id, available):
    settings = Settings(
        _env_file=None,
        bytan_data_source=data_source,
        sdu_session_key=key,
        sdu_platform_client_id=client_id,
    )

    assert sign_in_methods(settings).sdu_platform.available is available


@pytest.mark.parametrize(
    "data_source,key,client_id,sdu,platform,registration",
    [
        ("fixture", "", "", False, False, True),
        ("fixture", Fernet.generate_key().decode(), "fake-client", False, False, True),
        ("live", Fernet.generate_key().decode(), "", True, False, False),
        ("live", Fernet.generate_key().decode(), "fake-client", True, True, False),
        ("live", "", "fake-client", False, False, True),
    ],
)
def test_email_registration_is_open_only_when_no_sdu_door_is(
    data_source, key, client_id, sdu, platform, registration
):
    settings = Settings(
        _env_file=None,
        bytan_data_source=data_source,
        sdu_session_key=key,
        sdu_platform_client_id=client_id,
    )

    methods = sign_in_methods(settings)

    assert (methods.sdu.available, methods.sdu_platform.available) == (sdu, platform)
    assert methods.email_registration.available is registration
    assert email_registration_available(settings) is registration
