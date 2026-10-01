"""BYTAN-79: the sdu_student_number migration backfills sdu accounts and is reversible."""

from __future__ import annotations

from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from alembic import command
from app.core.config import get_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
PREVIOUS_REVISION = "d4a6c8e0b2f5"


@pytest.fixture
def alembic_config(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    yield config, url
    get_settings.cache_clear()


def _insert(conn, account_id, email, method):
    conn.execute(
        text(
            "INSERT INTO accounts (id, email, password_hash, auth_method, created_at) "
            "VALUES (:id, :email, NULL, :method, '2026-09-01 00:00:00')"
        ),
        {"id": account_id, "email": email, "method": method},
    )


def test_upgrade_backfills_sdu_accounts_only_and_downgrade_removes_the_column(alembic_config):
    config, url = alembic_config
    command.upgrade(config, PREVIOUS_REVISION)
    engine = create_engine(url)
    with engine.begin() as conn:
        _insert(conn, "a1", "200000001@stu.sdu.edu.kz", "sdu")
        _insert(conn, "a2", "fake.name@sdu.edu.kz", "sdu")
        _insert(conn, "a3", "200000001@sdu.edu.kz", "sdu")
        _insert(conn, "a4", "200000004@stu.sdu.edu.kz", "local")
        _insert(conn, "a5", "200000005@example.com", "sdu")

    command.upgrade(config, "head")

    with engine.begin() as conn:
        numbers = dict(conn.execute(text("SELECT id, sdu_student_number FROM accounts")).all())
    assert numbers == {"a1": "200000001", "a2": None, "a3": None, "a4": None, "a5": None}

    command.downgrade(config, PREVIOUS_REVISION)

    assert "sdu_student_number" not in {c["name"] for c in inspect(engine).get_columns("accounts")}
    engine.dispose()
