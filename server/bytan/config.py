import os
from dataclasses import dataclass
from functools import lru_cache

# Local Postgres for this branch (docker container bytan-v2-db). Never DATABASE_URL: in this repo
# that variable points at the SSH tunnel to the production database.
DEFAULT_DB_URL = "postgresql+psycopg://bytan:bytan@127.0.0.1:55440/bytan_v2"
DEV_SECRET = "dev-only-change-me"


@dataclass(frozen=True)
class Settings:
    db_url: str = os.getenv("BYTAN_DB_URL", DEFAULT_DB_URL)
    env: str = os.getenv("BYTAN_ENV", "development")  # development | test | production

    # JWT access tokens (HS256) + rotating opaque refresh tokens.
    jwt_secret: str = os.getenv("BYTAN_JWT_SECRET", DEV_SECRET)
    jwt_issuer: str = os.getenv("BYTAN_JWT_ISSUER", "bytan")
    access_minutes: int = int(os.getenv("BYTAN_ACCESS_MINUTES", "15"))
    refresh_days: int = int(os.getenv("BYTAN_REFRESH_DAYS", "30"))
    cookie_secure: bool = os.getenv("COOKIE_SECURE", "false").lower() == "true"

    # Fernet key that encrypts SDU Platform tokens and PKCE verifiers at rest.
    sdu_session_key: str = os.getenv("BYTAN_SDU_SESSION_KEY", "")
    sdu_client_id: str = os.getenv("SDU_CLIENT_ID", "")
    sdu_client_secret: str = os.getenv("SDU_CLIENT_SECRET", "")
    sdu_redirect_url: str = os.getenv("SDU_REDIRECT_URL", "")
    sdu_base_url: str = os.getenv("SDU_PLATFORM_BASE_URL", "https://api-sdu.javazhan.tech")
    sdu_cache_seconds: int = int(os.getenv("SDU_CACHE_SECONDS", "300"))

    openrouter_key: str = os.getenv("OPENROUTER_API_KEY", "")
    openrouter_model: str = os.getenv("OPENROUTER_MODEL", "anthropic/claude-haiku-4.5")

    def check(self) -> None:
        """Refuse to run production with development secrets."""
        if self.env == "production":
            if self.jwt_secret == DEV_SECRET or len(self.jwt_secret) < 32:
                raise RuntimeError("BYTAN_JWT_SECRET must be set to 32+ random characters in production")
            if self.sdu_client_id and not self.sdu_session_key:
                raise RuntimeError("BYTAN_SDU_SESSION_KEY is required when SDU sign-in is configured")


@lru_cache
def settings() -> Settings:
    return Settings()
