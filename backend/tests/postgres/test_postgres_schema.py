"""What SQLite cannot show: the migration chain and production constraints on real PostgreSQL."""

from __future__ import annotations

import os
import uuid

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models  # noqa: F401 - registers every table on Base.metadata
from alembic import command
from app.db.base import Base
from app.models.account import AccountModel
from app.models.assistant_draft import AssistantDraftModel

pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(
        not os.getenv("BYTAN_TEST_POSTGRES_URL"), reason="BYTAN_TEST_POSTGRES_URL is not set"
    ),
]


def test_migrations_apply_and_roll_back(pg_engine, alembic_config):
    command.upgrade(alembic_config, "head")
    assert {"accounts", "assistant_conversations", "assistant_turns"} <= set(
        inspect(pg_engine).get_table_names()
    )

    command.downgrade(alembic_config, "base")
    assert set(inspect(pg_engine).get_table_names()) <= {"alembic_version"}

    command.upgrade(alembic_config, "head")


def test_migrated_schema_matches_the_models(pg_engine, alembic_config):
    command.upgrade(alembic_config, "head")
    with pg_engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        assert compare_metadata(context, Base.metadata) == []


@pytest.fixture
def migrated(pg_engine, alembic_config):
    command.upgrade(alembic_config, "head")
    with Session(pg_engine) as session:
        session.add(AccountModel(id="a", email="a@example.com", password_hash="x"))
        session.flush()
        session.add(
            AssistantDraftModel(id="d", account_id="a", data_source="fixture", title="Plan")
        )
        session.commit()
    return pg_engine


def _conversation(connection, conversation_id, deleted=False):
    connection.execute(
        text(
            "INSERT INTO assistant_conversations (id, account_id, data_source, draft_id, title, "
            "revision, target_codes, preferences, context_draft_preferences, updated_at, "
            "deleted_at) VALUES (:id, 'a', 'fixture', 'd', 'Chat', 1, '[]', '{}', '{}', now(), "
            + ("now()" if deleted else "NULL")
            + ")"
        ),
        {"id": conversation_id},
    )


def _turn(connection, conversation_id, request_id, sequence):
    connection.execute(
        text(
            "INSERT INTO assistant_turns (id, conversation_id, request_id, sequence, message, "
            "status, draft_revision, created_at, started_at, claim_id) VALUES (:id, :c, :r, :s, "
            "'hi', 'pending', 1, now(), now(), 'claim')"
        ),
        {"id": uuid.uuid4().hex, "c": conversation_id, "r": request_id, "s": sequence},
    )


def test_one_active_conversation_per_draft_but_deleted_ones_do_not_count(migrated):
    with migrated.begin() as connection:
        _conversation(connection, "c1", deleted=True)
        _conversation(connection, "c2")
    with pytest.raises(IntegrityError), migrated.begin() as connection:
        _conversation(connection, "c3")


def test_turn_request_and_sequence_are_unique_per_conversation(migrated):
    with migrated.begin() as connection:
        _conversation(connection, "c1")
        _turn(connection, "c1", "r1", 2)
    with pytest.raises(IntegrityError), migrated.begin() as connection:
        _turn(connection, "c1", "r1", 3)
    with pytest.raises(IntegrityError), migrated.begin() as connection:
        _turn(connection, "c1", "r2", 2)


def test_deleting_the_account_cascades_to_chats_and_turns(migrated):
    with migrated.begin() as connection:
        _conversation(connection, "c1")
        _turn(connection, "c1", "r1", 2)
        connection.execute(text("DELETE FROM accounts WHERE id = 'a'"))
        assert connection.scalar(text("SELECT count(*) FROM assistant_turns")) == 0
        assert connection.scalar(text("SELECT count(*) FROM assistant_conversations")) == 0
