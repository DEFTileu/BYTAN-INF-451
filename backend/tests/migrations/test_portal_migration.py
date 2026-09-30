"""BYTAN-73: the portal tables migration is reversible."""

from __future__ import annotations

from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect

from alembic import command
from app.core.config import get_settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
PREVIOUS_REVISION = "2c3d4a5b6c7e"


@pytest.fixture
def alembic_config(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    yield config, url
    get_settings.cache_clear()


def _tables(url):
    engine = create_engine(url)
    try:
        return set(inspect(engine).get_table_names())
    finally:
        engine.dispose()


def test_upgrade_creates_and_downgrade_drops_the_portal_tables(alembic_config):
    config, url = alembic_config

    command.upgrade(config, "head")
    assert {"portal_sessions", "portal_challenges"} <= _tables(url)

    command.downgrade(config, PREVIOUS_REVISION)
    assert not {"portal_sessions", "portal_challenges"} & _tables(url)
