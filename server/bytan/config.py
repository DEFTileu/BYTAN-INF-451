import os
from dataclasses import dataclass
from functools import lru_cache


@dataclass(frozen=True)
class Settings:
    # Own variable on purpose: DATABASE_URL in this repo points at the production tunnel.
    db_url: str = os.getenv("BYTAN_DB_URL", "sqlite:///./bytan.db")
    openrouter_key: str = os.getenv("OPENROUTER_API_KEY", "")
    openrouter_model: str = os.getenv("OPENROUTER_MODEL", "anthropic/claude-haiku-4.5")
    sdu_client_id: str = os.getenv("SDU_CLIENT_ID", "")
    sdu_client_secret: str = os.getenv("SDU_CLIENT_SECRET", "")
    sdu_redirect_url: str = os.getenv("SDU_REDIRECT_URL", "")
    cookie_secure: bool = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    session_days: int = int(os.getenv("SESSION_DAYS", "30"))


@lru_cache
def settings() -> Settings:
    return Settings()
