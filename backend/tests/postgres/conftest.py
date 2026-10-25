"""Fixtures for the PostgreSQL-only checks.

Every test gets its own schema, so the database may be shared and is never dropped.
"""

from __future__ import annotations

import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from app.core.config import get_settings

BACKEND_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def pg_schema_url(monkeypatch) -> Iterator[str]:
    """A URL whose connections resolve every unqualified table inside a throwaway schema."""

    base = os.environ["BYTAN_TEST_POSTGRES_URL"]
    schema = "bytan_check_" + uuid.uuid4().hex
    admin = create_engine(base, hide_parameters=True)
    with admin.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    # PGOPTIONS rather than a URL option: alembic's config treats "%" in the URL as interpolation.
    monkeypatch.setenv("PGOPTIONS", f"-csearch_path={schema}")
    monkeypatch.setenv("DATABASE_URL", base)
    get_settings.cache_clear()
    try:
        yield base
    finally:
        get_settings.cache_clear()
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


@pytest.fixture
def alembic_config() -> Config:
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    return config


@pytest.fixture
def pg_engine(pg_schema_url: str) -> Iterator[Engine]:
    engine = create_engine(pg_schema_url, hide_parameters=True)
    yield engine
    engine.dispose()
