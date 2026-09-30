"""Test-only way to create a local account now that the API has no self-registration."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.email import normalize_email
from app.core.security import hash_password
from app.db.session import get_session
from app.models.account import AccountModel, new_account_id

DEFAULT_TEST_PW = "correct-horse"


def create_account(session: Session, email: str, password: str = DEFAULT_TEST_PW) -> AccountModel:
    account = AccountModel(
        id=new_account_id(),
        email=normalize_email(email),
        password_hash=hash_password(password),
    )
    session.add(account)
    session.commit()
    session.refresh(account)
    return account


def create_account_for_client(client, email: str, password: str = DEFAULT_TEST_PW) -> AccountModel:
    """Same, in the database the ``client`` fixture's app is wired to."""

    session = next(client.app.dependency_overrides[get_session]())
    try:
        return create_account(session, email, password)
    finally:
        session.close()
