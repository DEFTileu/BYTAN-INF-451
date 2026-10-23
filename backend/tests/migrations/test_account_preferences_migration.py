"""Preferences move from the student row to the account, and back on downgrade."""

from __future__ import annotations

from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, text

from alembic import command
from app.core.config import get_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
PREVIOUS_REVISION = "3c8d9e2f6a10"


@pytest.fixture
def alembic_config(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    yield config, url
    get_settings.cache_clear()


def test_upgrade_moves_preferences_to_the_account_and_downgrade_restores_them(alembic_config):
    config, url = alembic_config
    command.upgrade(config, PREVIOUS_REVISION)
    engine = create_engine(url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO students (id, program, year, credit_limit) VALUES ('s1', 'CS', 2, 21)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO accounts (id, email, auth_method, student_id, created_at) VALUES "
                "('a1', 'a1@sdu.edu.kz', 'local', 's1', '2026-09-01 00:00:00')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO preferences (student_id, earliest_start, preferred_free_days, "
                "preferred_instructors, max_credits) VALUES ('s1', '09:00:00', '[\"friday\"]', '[]', 18)"
            )
        )

    command.upgrade(config, "head")

    with engine.begin() as conn:
        rows = conn.execute(text("SELECT account_id, max_credits FROM account_preferences")).all()
    assert rows == [("a1", 18)]

    command.downgrade(config, PREVIOUS_REVISION)

    with engine.begin() as conn:
        rows = conn.execute(text("SELECT student_id, max_credits FROM preferences")).all()
    assert rows == [("s1", 18)]
    engine.dispose()
