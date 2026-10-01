"""Application settings, read from the environment and ``.env``.

Never hard-code a secret here; ``.env.example`` documents the keys.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List, Literal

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

    #: The ceiling on which data sources a deployment may use, not a per-request switch: "fixture"
    #: keeps every account on fixtures/synthetic/ and the SDU door shut (a fresh clone and CI run
    #: offline); "live" also admits accounts whose ``auth_method`` is ``sdu``. Which repository a
    #: request reads is decided from the account (app.services.data_source).
    bytan_data_source: Literal["fixture", "live"] = "fixture"

    sdu_base_url: str = "https://my.sdu.edu.kz"
    sdu_verify_tls: bool = True
    #: Fernet key that encrypts the portal session at rest. Required when ``live``; see
    #: app.core.session_crypto.
    sdu_session_key: str = ""
    sdu_session_ttl_minutes: int = 480
    sdu_challenge_ttl_minutes: int = 10

    #: SDU Platform OAuth (BYTAN-78). The feature is unavailable while the client id is empty; the
    #: real id is server env only.
    sdu_platform_base_url: str = "https://api-sdu.javazhan.tech"
    sdu_platform_client_id: str = ""
    sdu_platform_redirect_uri: str = (
        "https://api-bytan.javazhan.tech/api/v1/auth/sdu-platform/callback"
    )
    #: Where the OAuth callback sends the browser. Empty means the first CORS origin, which is
    #: the frontend in every deployment we run.
    frontend_base_url: str = ""

    #: Comma-separated SDU student numbers that administer BYTAN (BYTAN-77). Real numbers are
    #: identifying data: set them only in the server's env, never in the repo.
    bytan_admin_student_ids: str = ""

    #: "fake" is the scripted model used by evals and local development.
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
    def admin_student_ids(self) -> frozenset[str]:
        return frozenset(
            item.strip().lower() for item in self.bytan_admin_student_ids.split(",") if item.strip()
        )

    @property
    def frontend_url(self) -> str:
        base = self.frontend_base_url or (self.cors_origins[0] if self.cors_origins else "")
        return base.rstrip("/")

    @property
    def is_production(self) -> bool:
        return self.bytan_env.lower() == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
