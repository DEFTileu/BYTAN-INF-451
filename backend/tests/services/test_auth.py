"""AccountService.register — the use case behind the /auth/register route."""

from __future__ import annotations

import pytest
from sqlalchemy.orm import sessionmaker

from app.core.errors import EmailAlreadyRegisteredError
from app.core.security import verify_password
from app.services.auth import AccountService


@pytest.fixture
def session_factory(test_db_engine):
    return sessionmaker(bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True)


def test_register_stores_a_hash_not_the_password(session_factory):
    with session_factory() as session:
        account = AccountService(session).register("service.test@example.com", "correct-horse")

        assert account.password_hash != "correct-horse"
        assert verify_password("correct-horse", account.password_hash)


def test_register_rejects_an_already_registered_email(session_factory):
    with session_factory() as session:
        AccountService(session).register("service.dup@example.com", "correct-horse")

        with pytest.raises(EmailAlreadyRegisteredError):
            AccountService(session).register("service.dup@example.com", "another-password")
