"""Tests run against the local Postgres test database (container bytan-v2-db, db bytan_v2_test).

The URL must be set before bytan is imported: its engine is built at import time. The schema comes
from the Alembic migrations, so a test run also proves the migrations match the models.
"""

import os

os.environ["BYTAN_DB_URL"] = os.getenv(
    "BYTAN_TEST_DB_URL", "postgresql+psycopg://bytan:bytan@127.0.0.1:55440/bytan_v2_test"
)
os.environ["BYTAN_ENV"] = "test"
os.environ["BYTAN_JWT_SECRET"] = "test-secret-" + "x" * 40
os.environ.setdefault("BYTAN_SDU_SESSION_KEY", "6sM1o8m5kq0a3JbTQq0y9r5xV3m6h0wq7G8YyQ0zH1E=")
def isolate_provider_credentials():
    """Ignore ambient keys in ordinary tests; explicit live evals keep their configured key."""
    if os.getenv("BYTAN_LIVE_EVALS") != "1":
        os.environ["BYTAN_LLM_API_KEY"] = ""
        os.environ["OPENROUTER_API_KEY"] = ""


isolate_provider_credentials()

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from bytan.config import assert_local_db  # noqa: E402
from bytan.db import Base, engine  # noqa: E402
from bytan.main import app  # noqa: E402

EMAIL = "student@example.com"
PASSWORD = "password123"
HERE = os.path.dirname(os.path.dirname(__file__))


@pytest.fixture(scope="session", autouse=True)
def migrated():
    assert_local_db(engine.url, test=True)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    cfg = Config(os.path.join(HERE, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(HERE, "migrations"))
    command.upgrade(cfg, "head")


@pytest.fixture(autouse=True)
def fresh_db(migrated):
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} CASCADE"))


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def signed_in(client):
    response = client.post("/api/auth/register", json={"email": EMAIL, "password": PASSWORD})
    assert response.status_code == 200
    return client


@pytest.fixture(autouse=True)
def assistant_flag_off(monkeypatch):
    """The older chat tests describe the v1 agent, so BYTAN_ASSISTANT_V2 in the environment must not change
    them; the v2 tests turn the flag on for themselves."""
    from dataclasses import replace

    from bytan.config import settings
    from bytan.routes import chats

    monkeypatch.setattr(chats, "settings", lambda: replace(settings(), assistant_v2=False))


def ws_turn(client: TestClient, chat_id: str, body: dict) -> list[tuple[str, dict]]:
    """Runs one assistant turn over the chat WebSocket and returns its (event, data) frames."""
    events = []
    with client.websocket_connect(f"/api/chats/{chat_id}/ws") as ws:
        ws.send_json(body)
        while True:
            frame = ws.receive_json()
            events.append((frame["event"], frame["data"]))
            if frame["event"] in ("done", "error"):
                return events
