"""Server-side session revocation: idempotence, the concurrent-logout race, and pruning."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.session import SessionClaims
from app.db.base import Base
from app.models.revoked_session import RevokedSessionModel
from app.services.sessions import SessionService


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _claims(session_id: str, expires_in: timedelta = timedelta(days=1)) -> SessionClaims:
    return SessionClaims(
        account_id="acc", session_id=session_id, expires_at=datetime.now(timezone.utc) + expires_in
    )


def test_revoke_marks_the_session_and_is_repeatable(db):
    service = SessionService(db)
    claims = _claims("s1")

    service.revoke(claims)
    service.revoke(claims)

    assert service.is_revoked("s1")
    assert not service.is_revoked("other")


def test_concurrent_revoke_of_the_same_session_is_not_an_error(db, monkeypatch):
    service = SessionService(db)
    service.revoke(_claims("s1"))
    # The racing request's existence check ran before the other one committed.
    with monkeypatch.context() as patch:
        patch.setattr(db, "get", lambda *a, **k: None)
        service.revoke(_claims("s1"))

    assert service.is_revoked("s1")
    assert len(db.execute(select(RevokedSessionModel)).all()) == 1


def test_revoke_prunes_rows_whose_token_has_expired(db):
    service = SessionService(db)
    service.revoke(_claims("old", expires_in=timedelta(seconds=-60)))
    assert service.is_revoked("old")

    service.revoke(_claims("new"))

    assert not service.is_revoked("old")
    assert service.is_revoked("new")
