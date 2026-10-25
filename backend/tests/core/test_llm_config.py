import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_provider_typo_and_missing_key_fail_instead_of_silent_fake_fallback():
    for values in (
        {"bytan_llm_provider": "typo"},
        {"bytan_llm_provider": "openrouter", "bytan_llm_api_key": ""},
    ):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, **values)


def test_key_is_hidden_and_cors_accepts_json_or_csv():
    assert "private-key" not in repr(Settings(_env_file=None, bytan_llm_api_key="private-key"))
    for value in ('["https://example.org"]', "https://example.org"):
        assert Settings(_env_file=None, cors_origins=value).cors_origins == ["https://example.org"]


def test_cache_maximum_is_three_hours():
    assert Settings(_env_file=None).sdu_data_cache_ttl_seconds == 10800
    with pytest.raises(ValidationError):
        Settings(_env_file=None, sdu_data_cache_ttl_seconds=10801)


def test_seat_lifetime_is_separate_and_defaults_to_the_study_value():
    assert Settings(_env_file=None).sdu_seat_cache_ttl_seconds == 10800
    shorter = Settings(_env_file=None, sdu_seat_cache_ttl_seconds=60)
    assert shorter.sdu_data_cache_ttl_seconds == 10800
    with pytest.raises(ValidationError):
        Settings(_env_file=None, sdu_seat_cache_ttl_seconds=10801)
    assert Settings(_env_file=None).sdu_seat_refresh_min_interval_seconds == 60


def test_startup_validation_errors_do_not_render_other_secrets():
    with pytest.raises(ValidationError) as caught:
        Settings(
            _env_file=None,
            bytan_llm_provider="openrouter",
            bytan_llm_api_key="",
            secret_key="synthetic-private-session-key",
            database_url="postgresql://user:synthetic-private-password@localhost/db",
        )
    assert "synthetic-private" not in str(caught.value)
    assert "input_value" not in str(caught.value)
