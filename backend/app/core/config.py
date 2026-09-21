"""Application settings.

Read from the environment (and `.env` when present). Never hard-code a secret here; never commit a
filled `.env`. See `.env.example` for the documented keys.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = REPO_ROOT / "fixtures" / "synthetic"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    bytan_env: str = "development"
    database_url: str = "postgresql+psycopg://bytan:bytan@localhost:5432/bytan"
    secret_key: str = "CHANGEME"
    cors_origins: List[str] = ["http://localhost:5173"]

    #: How long a session cookie (app.core.session) stays valid. Two weeks is long enough that a
    #: student is not dropped mid-registration-window, short enough that a stolen cookie expires.
    session_token_expire_minutes: int = 60 * 24 * 14

    #: "fixture" reads fixtures/synthetic/; "live" uses the SDU adapter.
    #: Fixture is the default so a fresh clone works with no database and no credentials.
    bytan_data_source: str = "fixture"

    #: "fake" is a scripted model used by the eval suite and by local development.
    bytan_llm_provider: str = "fake"
    bytan_llm_model: str = ""
    bytan_llm_api_key: str = ""

    fixtures_dir: Path = FIXTURES_DIR

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @property
    def is_production(self) -> bool:
        return self.bytan_env.lower() == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
