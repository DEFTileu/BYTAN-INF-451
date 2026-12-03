import json
import os
from dataclasses import dataclass
from functools import lru_cache

from sqlalchemy.engine import URL, make_url

# Local Postgres for this branch (docker container bytan-v2-db). Never DATABASE_URL: in this repo
# that variable points at the SSH tunnel to the production database.
DEFAULT_DB_URL = "postgresql+psycopg://bytan:bytan@127.0.0.1:55440/bytan_v2"
DEV_SECRET = "dev-only-change-me"
LOCAL_HOSTS = ("127.0.0.1", "localhost")
LOCAL_PORT = 55440
FORBIDDEN_PORTS = (5433, 55432)  # production tunnel and the restored copy: never, in any environment


def assert_local_db(url: str | URL, *, test: bool = False) -> None:
    """Refuse a database URL that is not this branch's local container (or any URL but the forbidden
    ports in production). With test=True the database name must end in _test: tests drop the schema."""
    parsed = make_url(url)
    if parsed.port in FORBIDDEN_PORTS:
        raise RuntimeError(f"Refusing database port {parsed.port}: it is never this branch's database")
    if os.getenv("BYTAN_ENV") != "production" and (parsed.host not in LOCAL_HOSTS or parsed.port != LOCAL_PORT):
        raise RuntimeError(f"Refusing database {parsed.host}:{parsed.port}: expected 127.0.0.1:{LOCAL_PORT}")
    if test and not (parsed.database or "").endswith("_test"):
        raise RuntimeError(f"Refusing database {parsed.database!r}: a test database name must end in _test")


def _driver(url: str) -> str:
    """Hosting platforms hand out postgres:// or postgresql:// URLs; SQLAlchemy needs the psycopg driver named."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def _origins() -> tuple[str, ...]:
    """Sites allowed to open the chat WebSocket from another host. BYTAN_ALLOWED_ORIGINS is
    comma-separated; the old backend's CORS_ORIGINS (a JSON list) is read when it is unset."""
    raw = os.getenv("BYTAN_ALLOWED_ORIGINS")
    if raw is None and os.getenv("CORS_ORIGINS"):
        try:
            return tuple(json.loads(os.environ["CORS_ORIGINS"]))
        except ValueError:
            return ()
    return tuple(o.strip() for o in (raw or "").split(",") if o.strip())


@dataclass(frozen=True)
class Settings:
    db_url: str = _driver(os.getenv("BYTAN_DB_URL", DEFAULT_DB_URL))
    admin_account_ids: frozenset[str] = frozenset(
        value.strip() for value in os.getenv("BYTAN_ADMIN_ACCOUNT_IDS", "").split(",") if value.strip())
    allowed_origins: tuple[str, ...] = _origins()
    env: str = os.getenv("BYTAN_ENV", "development")  # development | test | production

    # JWT access tokens (HS256) + rotating opaque refresh tokens.
    jwt_secret: str = os.getenv("BYTAN_JWT_SECRET", DEV_SECRET)
    jwt_issuer: str = os.getenv("BYTAN_JWT_ISSUER", "bytan")
    access_minutes: int = int(os.getenv("BYTAN_ACCESS_MINUTES", "15"))
    refresh_days: int = int(os.getenv("BYTAN_REFRESH_DAYS", "30"))
    cookie_secure: bool = os.getenv("COOKIE_SECURE", "false").lower() == "true"

    # Fernet key that encrypts SDU Platform tokens and PKCE verifiers at rest.
    # The old backend's names are accepted too, so the production .env keeps working.
    sdu_session_key: str = os.getenv("BYTAN_SDU_SESSION_KEY") or os.getenv("SDU_SESSION_KEY", "")
    sdu_client_id: str = os.getenv("SDU_CLIENT_ID") or os.getenv("SDU_PLATFORM_CLIENT_ID", "")
    # Email accounts use the synthetic demo data; deployments can disable this sign-in method.
    email_sign_in: bool = os.getenv("BYTAN_EMAIL_SIGN_IN", "true").lower() == "true"
    # File in bytan/data/ that email accounts plan with (demo_v2.json, or demo_owner.json for the owner's study plan).
    demo_data: str = os.getenv("BYTAN_DEMO_DATA", "demo_v2.json")
    sdu_client_secret: str = os.getenv("SDU_CLIENT_SECRET", "")
    sdu_redirect_url: str = os.getenv("SDU_REDIRECT_URL") or os.getenv("SDU_PLATFORM_REDIRECT_URI", "")
    sdu_base_url: str = os.getenv("SDU_PLATFORM_BASE_URL", "https://api-sdu.javazhan.tech")
    sdu_cache_seconds: int = int(os.getenv("SDU_CACHE_SECONDS", "300"))  # personal data, per SDU session
    sdu_sections_fresh_seconds: int = int(os.getenv("SDU_SECTIONS_FRESH_SECONDS", "120"))  # seats move during registration
    sdu_stale_seconds: int = int(os.getenv("SDU_STALE_SECONDS", "1800"))  # extra window served stale while refreshing
    sdu_personal_cache_max: int = int(os.getenv("SDU_PERSONAL_CACHE_MAX", "1024"))  # sessions
    sdu_sections_cache_max: int = int(os.getenv("SDU_SECTIONS_CACHE_MAX", "512"))  # courses

    # Timetable search limit (nodes); the search says search_complete=false when it stops there.
    planner_node_cap: int = int(os.getenv("BYTAN_PLANNER_NODE_CAP", "60000"))

    # Same variables and model as the old backend, so the deployed OpenRouter key works unchanged.
    openrouter_key: str = os.getenv("BYTAN_LLM_API_KEY") or os.getenv("OPENROUTER_API_KEY", "")
    openrouter_model: str = os.getenv("BYTAN_LLM_MODEL") or os.getenv("OPENROUTER_MODEL", "deepseek/deepseek-v4.1-flash")

    # Assistant v2 (spec docs/plans/semester-planner-agent.md §8): the agent that works on the server-side plan.
    # Off by default, so production keeps the v1 agent until the owner switches it on.
    assistant_v2: bool = os.getenv("BYTAN_ASSISTANT_V2", "false").lower() in ("1", "true", "yes", "on")
    # "none" leaves temperature out: with require_parameters, some ZDR endpoints (Claude on Vertex/Bedrock) refuse it.
    assistant_temperature: float | None = (
        None if os.getenv("BYTAN_ASSISTANT_TEMPERATURE", "0.2").strip().lower() in ("", "none")
        else float(os.getenv("BYTAN_ASSISTANT_TEMPERATURE", "0.2")))
    assistant_max_tokens: int = int(os.getenv("BYTAN_ASSISTANT_MAX_TOKENS", "700"))

    def check(self) -> None:
        """Refuse to run production with development secrets."""
        if self.env == "production":
            if self.jwt_secret == DEV_SECRET or len(self.jwt_secret) < 32:
                raise RuntimeError("BYTAN_JWT_SECRET must be set to 32+ random characters in production")
            if not self.cookie_secure:
                raise RuntimeError("COOKIE_SECURE=true is required in production")
            if self.sdu_client_id and not self.sdu_session_key:
                raise RuntimeError("BYTAN_SDU_SESSION_KEY is required when SDU sign-in is configured")


@lru_cache
def settings() -> Settings:
    return Settings()
