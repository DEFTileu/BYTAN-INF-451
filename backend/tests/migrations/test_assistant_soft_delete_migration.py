"""Soft deletion preserves existing conversations and history across schema upgrades."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from alembic import command
from app.core.config import get_settings
from app.models.account import AccountModel
from app.models.assistant_conversation import AssistantConversationModel, AssistantTurnModel
from app.models.assistant_draft import AssistantDraftModel


def test_soft_delete_migration_preserves_history_and_is_reversible(tmp_path, monkeypatch):
    backend = Path(__file__).resolve().parents[2]
    url = f"sqlite:///{tmp_path / 'soft-delete.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "alembic"))
    engine = create_engine(url)
    try:
        command.upgrade(config, "head")
        with Session(engine) as session:
            session.add(
                AccountModel(id="owner", email="migration@example.com", password_hash="test")
            )
            session.commit()
            session.add(
                AssistantDraftModel(
                    id="d" * 32, account_id="owner", data_source="fixture", title="Plan"
                )
            )
            session.commit()
            session.add(
                AssistantConversationModel(
                    id="c" * 32,
                    account_id="owner",
                    data_source="fixture",
                    draft_id="d" * 32,
                    title="Chat",
                )
            )
            session.commit()
            session.add(
                AssistantTurnModel(
                    id="t" * 32,
                    conversation_id="c" * 32,
                    request_id="r" * 36,
                    sequence=2,
                    message="Saved message",
                    status="completed",
                    draft_revision=1,
                    claim_id="claim",
                )
            )
            session.commit()
        command.downgrade(config, "a7d9f1b3c5e8")
        assert "deleted_at" not in {
            row["name"] for row in inspect(engine).get_columns("assistant_conversations")
        }
        command.upgrade(config, "head")
        with engine.begin() as connection:
            assert (
                connection.execute(text("SELECT deleted_at FROM assistant_conversations")).scalar()
                is None
            )
            connection.execute(
                text("UPDATE assistant_conversations SET deleted_at = CURRENT_TIMESTAMP")
            )
        command.downgrade(config, "a7d9f1b3c5e8")
        with engine.connect() as connection:
            assert (
                connection.execute(text("SELECT message FROM assistant_turns")).scalar()
                == "Saved message"
            )
            assert connection.execute(text("SELECT title FROM assistant_drafts")).scalar() == "Plan"
            assert (
                connection.execute(text("SELECT title FROM assistant_conversations")).scalar()
                == "Chat"
            )
        command.upgrade(config, "head")
    finally:
        engine.dispose()
        get_settings.cache_clear()
