"""Existing plans become empty chats; upgrade/downgrade preserve accounts and plans."""

from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import Session

from alembic import command
from app.core.config import get_settings
from app.models.account import AccountModel
from app.models.assistant_conversation import AssistantConversationModel
from app.models.assistant_draft import AssistantDraftModel


def test_conversation_migration_backfills_and_is_reversible(tmp_path, monkeypatch):
    backend = Path(__file__).resolve().parents[2]
    url = f"sqlite:///{tmp_path / 'chats.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "alembic"))
    try:
        command.upgrade(config, "f6c8e0a2b4d7")
        engine = create_engine(url)
        with Session(engine, expire_on_commit=False) as session:
            session.add(
                AccountModel(id="synthetic", email="fixture@example.com", password_hash="fixture")
            )
            session.commit()
            draft = AssistantDraftModel(
                id="d" * 32, account_id="synthetic", data_source="fixture", title="Existing plan"
            )
            session.add(draft)
            session.commit()
        command.upgrade(config, "head")
        with Session(engine) as session:
            conversation = session.scalar(select(AssistantConversationModel))
            assert conversation.draft_id == "d" * 32
            assert conversation.title == "Existing plan"
            assert conversation.target_codes == []
            assert conversation.revision == 1
        assert "assistant_turns" in inspect(engine).get_table_names()
        command.downgrade(config, "f6c8e0a2b4d7")
        assert "assistant_conversations" not in inspect(engine).get_table_names()
        with Session(engine) as session:
            assert session.get(AssistantDraftModel, "d" * 32).title == "Existing plan"
        command.upgrade(config, "head")
        engine.dispose()
    finally:
        get_settings.cache_clear()
