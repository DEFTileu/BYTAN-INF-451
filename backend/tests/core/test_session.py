"""Session tokens: signing, decoding, and the production placeholder-secret guard (BYTAN-13)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.core.config import Settings
from app.core.session import (
    InsecureSecretKeyError,
    assert_can_issue_sessions,
    create_session_token,
    decode_session_claims,
    decode_session_token,
)


def _settings(**overrides) -> Settings:
    defaults = {"secret_key": "a-real-generated-secret", "bytan_env": "development"}
    defaults.update(overrides)
    return Settings(**defaults)


def test_a_token_round_trips_to_the_account_id():
    settings = _settings()
    token = create_session_token("account-123", settings=settings)

    assert decode_session_token(token, settings=settings) == "account-123"


def test_the_token_payload_carries_no_email_or_name():
    """CLAUDE.md §11 — a bearer credential a proxy might log must not identify the student."""

    settings = _settings()
    token = create_session_token("account-123", settings=settings)

    import jwt as pyjwt

    payload = pyjwt.decode(token, settings.secret_key, algorithms=["HS256"])
    assert payload["sub"] == "account-123"
    assert set(payload) <= {"sub", "jti", "iat", "exp"}


def test_a_token_signed_with_a_different_key_does_not_decode():
    token = create_session_token("account-123", settings=_settings(secret_key="key-one"))

    assert decode_session_token(token, settings=_settings(secret_key="key-two")) is None


def test_a_garbage_token_does_not_decode():
    assert decode_session_token("not-a-jwt-at-all", settings=_settings()) is None


def test_an_expired_token_does_not_decode():
    settings = _settings(session_token_expire_minutes=-1)
    token = create_session_token("account-123", settings=settings)

    assert decode_session_token(token, settings=settings) is None


def test_assert_can_issue_sessions_blocks_the_placeholder_key_in_production():
    settings = _settings(bytan_env="production", secret_key="CHANGEME")

    with pytest.raises(InsecureSecretKeyError):
        assert_can_issue_sessions(settings)


def test_assert_can_issue_sessions_allows_a_real_key_in_production():
    settings = _settings(bytan_env="production", secret_key="a-real-generated-secret")

    assert_can_issue_sessions(settings)  # does not raise


def test_assert_can_issue_sessions_allows_the_placeholder_key_in_development():
    settings = _settings(bytan_env="development", secret_key="CHANGEME")

    assert_can_issue_sessions(settings)  # does not raise


def test_each_token_gets_its_own_session_id():
    settings = _settings()

    first = decode_session_claims(create_session_token("account-123", settings=settings), settings)
    second = decode_session_claims(create_session_token("account-123", settings=settings), settings)

    assert first.session_id != second.session_id


def test_token_without_a_session_id_does_not_authenticate():
    settings = _settings()
    now = datetime.now(timezone.utc)
    legacy = jwt.encode(
        {"sub": "account-123", "iat": now, "exp": now + timedelta(minutes=5)},
        settings.secret_key,
        algorithm="HS256",
    )

    assert decode_session_claims(legacy, settings) is None
