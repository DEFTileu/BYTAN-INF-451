"""AccountService.register — the use case behind the /auth/register route."""

from __future__ import annotations

import pytest
from sqlalchemy.orm import sessionmaker

from app.core.errors import EmailAlreadyRegisteredError, ValidationError
from app.core.security import verify_password
from app.services.auth import AccountService
from tests.accounts import DEFAULT_TEST_PW


@pytest.fixture
def session_factory(test_db_engine):
    return sessionmaker(bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True)


def test_register_stores_a_hash_not_the_password(session_factory):
    with session_factory() as session:
        account = AccountService(session).register("service.test@sdu.edu.kz", DEFAULT_TEST_PW)

        assert account.password_hash != DEFAULT_TEST_PW
        assert verify_password(DEFAULT_TEST_PW, account.password_hash)


def test_register_rejects_an_already_registered_email(session_factory):
    with session_factory() as session:
        AccountService(session).register("service.dup@sdu.edu.kz", DEFAULT_TEST_PW)

        with pytest.raises(EmailAlreadyRegisteredError):
            AccountService(session).register("service.dup@sdu.edu.kz", DEFAULT_TEST_PW)


def test_register_rejects_a_non_sdu_address(session_factory):
    with session_factory() as session, pytest.raises(ValidationError):
        AccountService(session).register("someone@gmail.com", DEFAULT_TEST_PW)
