from app.core.config import REPO_ROOT, Settings


def test_example_environment_loads_documented_comma_separated_cors_origins():
    settings = Settings(_env_file=REPO_ROOT / ".env.example")

    assert settings.cors_origins == ["http://localhost:5173"]


def test_cors_origins_accept_comma_separated_and_json_environment_values(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173, https://demo.example")
    comma_separated = Settings(_env_file=None)
    monkeypatch.setenv("CORS_ORIGINS", '["http://localhost:5173", "https://demo.example"]')
    json_array = Settings(_env_file=None)

    expected = ["http://localhost:5173", "https://demo.example"]
    assert comma_separated.cors_origins == expected
    assert json_array.cors_origins == expected


def test_openrouter_model_default_and_api_key_are_not_in_settings_repr():
    settings = Settings(_env_file=None, bytan_llm_api_key="test-secret-key")

    assert settings.bytan_llm_model == "deepseek/deepseek-v4.1-flash"
    assert "test-secret-key" not in repr(settings)
