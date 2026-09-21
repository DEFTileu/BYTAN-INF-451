"""Account use cases.

Registration only (BYTAN-12): create an account in our own database from an email and a password.
No SDU credential is ever requested or stored, and nothing is written to the live SDU portal
(CLAUDE.md §4, §6).
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import EmailAlreadyRegisteredError
from app.core.security import hash_password
from app.models.account import AccountModel, new_account_id


class AccountService:
    """Orchestrates account creation. The transaction lives here, not in the route."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def register(self, email: str, password: str) -> AccountModel:
        normalized_email = email.strip().lower()

        # Pre-check for a fast, friendly error in the common case. The unique index on
        # accounts.email is the real guarantee — see the IntegrityError handling below — so two
        # concurrent requests for the same email cannot both succeed.
        existing = self._session.execute(
            select(AccountModel).where(AccountModel.email == normalized_email)
        ).scalar_one_or_none()
        if existing is not None:
            raise EmailAlreadyRegisteredError(f"{normalized_email} is already registered")

        account = AccountModel(
            id=new_account_id(),
            email=normalized_email,
            password_hash=hash_password(password),
        )
        self._session.add(account)
        try:
            self._session.commit()
        except IntegrityError as exc:
            # The race the pre-check cannot close: two requests for the same email committed
            # between the SELECT above and this INSERT. The database's unique constraint is the
            # real source of truth; we translate its failure into the same stable error code.
            self._session.rollback()
            raise EmailAlreadyRegisteredError(f"{normalized_email} is already registered") from exc

        self._session.refresh(account)
        return account
