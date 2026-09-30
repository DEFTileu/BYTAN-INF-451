"""BYTAN-49: the auth_method migration is reversible and backfills existing accounts as local."""

from __future__ import annotations

from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError

from alembic import command
from app.core.config import get_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
PREVIOUS_REVISION = "19ee7fef1a6b"


@pytest.fixture
def alembic_config(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    yield config, url
    get_settings.cache_clear()


def _accounts_columns(url):
    engine = create_engine(url)
    try:
        return {c["name"]: c for c in inspect(engine).get_columns("accounts")}
    finally:
        engine.dispose()


def test_upgrade_adds_auth_method_and_relaxes_password_hash(alembic_config):
    config, url = alembic_config
    command.upgrade(config, PREVIOUS_REVISION)
    engine = create_engine(url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO accounts (id, email, password_hash, created_at) "
                "VALUES ('a1', 'old@sdu.edu.kz', 'hash', '2026-09-01 00:00:00')"
            )
        )

    command.upgrade(config, "head")

    columns = _accounts_columns(url)
    assert columns["auth_method"]["nullable"] is False
    assert columns["password_hash"]["nullable"] is True
    with engine.begin() as conn:
        assert conn.execute(text("SELECT auth_method FROM accounts")).scalar_one() == "local"
        conn.execute(
            text(
                "INSERT INTO accounts (id, email, password_hash, auth_method, created_at) "
                "VALUES ('a2', 'sdu@sdu.edu.kz', NULL, 'sdu', '2026-09-30 00:00:00')"
            )
        )
        with pytest.raises(IntegrityError):
            conn.execute(
                text(
                    "INSERT INTO accounts (id, email, auth_method, created_at) "
                    "VALUES ('a3', 'bad@sdu.edu.kz', 'other', '2026-09-30 00:00:00')"
                )
            )
    engine.dispose()


def test_downgrade_restores_the_previous_shape(alembic_config):
    config, url = alembic_config
    command.upgrade(config, "head")

    command.downgrade(config, PREVIOUS_REVISION)

    columns = _accounts_columns(url)
    assert "auth_method" not in columns
    assert columns["password_hash"]["nullable"] is False
