"""Application settings, read from the environment and ``.env``.

Never hard-code a secret here; ``.env.example`` documents the keys.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated, List, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = REPO_ROOT / "fixtures" / "synthetic"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    bytan_env: str = "development"
    database_url: str = "postgresql+psycopg://bytan:bytan@localhost:5432/bytan"
    secret_key: str = "CHANGEME"
    cors_origins: Annotated[List[str], NoDecode] = ["http://localhost:5173"]

    #: How long a session cookie (app.core.session) stays valid. Two weeks is long enough that a
    #: student is not dropped mid-registration-window, short enough that a stolen cookie expires.
    session_token_expire_minutes: int = 60 * 24 * 14

    #: The ceiling on which data sources a deployment may use, not a per-request switch: "fixture"
    #: keeps every account on fixtures/synthetic/ and the SDU door shut (a fresh clone and CI run
    #: offline); "live" also admits accounts whose ``auth_method`` is ``sdu``. Which repository a
    #: request reads is decided from the account (app.services.data_source).
    bytan_data_source: Literal["fixture", "live"] = "fixture"

    #: Fernet key that encrypts the SDU Platform token and OAuth verifier at rest. Required when
    #: ``live``; see app.core.session_crypto.
    sdu_session_key: str = ""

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
    bytan_llm_provider: Literal["fake", "openrouter"] = "fake"
    bytan_llm_model: str = "deepseek/deepseek-v4.1-flash"
    bytan_llm_api_key: str = Field(default="", repr=False)

    #: Paid-model guards (in-process, per API worker). 0 disables a limit. The numbers are product
    #: decisions, so every default leaves today's behaviour unchanged.
    bytan_llm_account_rate_limit: int = Field(default=0, ge=0)
    bytan_llm_ip_rate_limit: int = Field(default=0, ge=0)
    bytan_llm_rate_window_seconds: int = Field(default=60, ge=1)
    bytan_llm_account_max_concurrent: int = Field(default=0, ge=0)
    bytan_llm_budget_calls: int = Field(default=0, ge=0)
    bytan_llm_budget_window_seconds: int = Field(default=86400, ge=1)
    sdu_data_cache_ttl_seconds: int = Field(default=10800, ge=0, le=10800)
    #: Section capacity/enrollment changes while registration is open, unlike the transcript, so
    #: it has its own lifetime. The default keeps the previous shared value; the product owner
    #: has not yet chosen a shorter one.
    sdu_seat_cache_ttl_seconds: int = Field(default=10800, ge=0, le=10800)
    #: An explicit refresh inside this window returns the stored snapshot instead of asking SDU
    #: Platform again, so the button cannot be used to hammer the upstream. 0 disables the guard.
    sdu_seat_refresh_min_interval_seconds: int = Field(default=60, ge=0, le=10800)

    fixtures_dir: Path = FIXTURES_DIR

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            if value.lstrip().startswith("["):
                import json

                return json.loads(value)
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def _require_model_key(self) -> Settings:
        if self.bytan_llm_provider == "openrouter" and not self.bytan_llm_api_key.strip():
            raise ValueError("BYTAN_LLM_API_KEY is required for BYTAN_LLM_PROVIDER=openrouter")
        return self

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
