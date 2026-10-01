"""GET /auth/methods (BYTAN-76, BYTAN-85): which sign-in doors this deployment offers."""

from __future__ import annotations

import pytest
from cryptography.fernet import Fernet

from app.core.config import Settings, get_settings
from app.main import app as fastapi_app
from app.services.sign_in_options import email_registration_available, sign_in_methods

KEY = Fernet.generate_key().decode()


def _settings(data_source: str, key: str, client_id: str) -> Settings:
    return Settings(
        _env_file=None,
        bytan_data_source=data_source,
        sdu_session_key=key,
        sdu_platform_client_id=client_id,
    )


@pytest.mark.parametrize(
    "data_source,key,client_id,platform",
    [
        ("live", KEY, "fake-client", True),
        ("live", KEY, "", False),
        ("live", "", "fake-client", False),
        ("live", "not-a-fernet-key", "fake-client", False),
        ("fixture", KEY, "fake-client", False),
        ("fixture", "", "", False),
    ],
)
def test_sdu_platform_needs_live_a_key_and_a_client_id(data_source, key, client_id, platform):
    settings = _settings(data_source, key, client_id)

    methods = sign_in_methods(settings)

    assert methods.sdu_platform.available is platform
    assert methods.email.available is True
    assert methods.email_registration.available is (not platform)
    assert email_registration_available(settings) is (not platform)


@pytest.mark.parametrize(
    "data_source,key,client_id,platform",
    [("fixture", "", "", False), ("live", KEY, "fake-client", True), ("live", KEY, "", False)],
)
def test_methods_endpoint_is_public_and_has_no_portal_door(
    client, data_source, key, client_id, platform
):
    fastapi_app.dependency_overrides[get_settings] = lambda: _settings(data_source, key, client_id)
    try:
        response = client.get("/api/v1/auth/methods")
    finally:
        fastapi_app.dependency_overrides.pop(get_settings, None)

    assert response.status_code == 200
    assert response.json() == {
        "sdu_platform": {"available": platform},
        "email": {"available": True},
        "email_registration": {"available": not platform},
    }


def test_methods_endpoint_has_a_stable_operation_id(client):
    schema = client.get("/openapi.json").json()

    assert schema["paths"]["/api/v1/auth/methods"]["get"]["operationId"] == "get_sign_in_methods"


def test_no_route_accepts_an_sdu_password(client):
    schema = client.get("/openapi.json").json()

    assert not [path for path in schema["paths"] if path.startswith("/api/v1/auth/sdu/")]
    assert "SduLoginRequest" not in schema["components"]["schemas"]
