"""Revision comparison happens in SQL, even for separate sessions."""

from datetime import datetime, timezone

import pytest
from sqlalchemy.orm import Session

from app.core.errors import ConflictError
from app.repositories.assistant_drafts import AssistantDraftRepository
from tests.accounts import create_account


def test_two_writers_cannot_overwrite_same_revision(test_db_engine):
    with (
        Session(test_db_engine, expire_on_commit=False) as first,
        Session(test_db_engine, expire_on_commit=False) as second,
    ):
        owner = create_account(first, "draft-race@example.com")
        first_repository = AssistantDraftRepository(first, owner.id, "fixture")
        second_repository = AssistantDraftRepository(second, owner.id, "fixture")
        row = first_repository.create(
            {
                "title": "Original",
                "course_codes": [],
                "section_ids": [],
                "preferences": {},
                "note": "",
            }
        )
        stale = second_repository.get(row.id)
        assert stale.revision == 1
        first_repository.update(
            row.id, 1, {"title": "First edit", "updated_at": datetime.now(timezone.utc)}
        )
        with pytest.raises(ConflictError):
            second_repository.update(row.id, 1, {"title": "Second edit"})
        restored = second_repository.get(row.id)
        assert restored.title == "First edit"
        assert restored.revision == 2
