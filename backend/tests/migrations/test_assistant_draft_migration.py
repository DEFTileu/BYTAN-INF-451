"""Assistant plan schema is deployable and reversible without affecting accounts."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, inspect

from alembic import command
from app.core.config import get_settings


def test_assistant_draft_migration_reversible(tmp_path, monkeypatch):
    backend = Path(__file__).resolve().parents[2]
    url = f"sqlite:///{tmp_path / 'plans.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "alembic"))
    try:
        command.upgrade(config, "head")
        engine = create_engine(url)
        inspector = inspect(engine)
        assert "assistant_drafts" in inspector.get_table_names()
        assert {value["name"] for value in inspector.get_columns("assistant_drafts")} >= {
            "account_id",
            "revision",
            "section_ids",
            "section_courses",
            "preferences",
        }
        assert inspector.get_foreign_keys("assistant_drafts")[0]["referred_table"] == "accounts"
        engine.dispose()
        command.downgrade(config, "e5b7d9f1a3c6")
        engine = create_engine(url)
        assert "assistant_drafts" not in inspect(engine).get_table_names()
        assert "accounts" in inspect(engine).get_table_names()
        engine.dispose()
        command.upgrade(config, "head")
    finally:
        get_settings.cache_clear()
