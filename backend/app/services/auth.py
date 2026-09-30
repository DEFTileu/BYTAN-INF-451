"""Account use cases.

Registration (BYTAN-12) and login (BYTAN-13) against our own ``accounts`` table. No SDU credential
is ever requested or stored, and nothing is written to the live SDU portal (CLAUDE.md §4, §6).

Settings changes made by an already-signed-in student live in ``app.services.account``; both
modules share one email rule (``app.core.email``) and one generic credentials message
(:data:`INVALID_CREDENTIALS_MESSAGE`), so registration and an email change cannot drift apart.
"""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.email import normalize_email, normalize_sdu_email
from app.core.errors import EmailAlreadyRegisteredError, InvalidCredentialsError
from app.core.security import hash_password, verify_password
from app.models.account import AccountModel, new_account_id

#: The one wording for a failed credentials check, shared with ``app.services.account`` so a failed
#: settings check and a failed login are indistinguishable (BYTAN-13). It names both fields on
#: purpose: a message that named only the wrong one would be the leak this exists to prevent.
INVALID_CREDENTIALS_MESSAGE = "Incorrect email or password."

#: Computed once, at import time, from a password nobody's account can ever hash to. Verifying
#: against this on an unknown email keeps the login code path doing the same bcrypt work whether
#: or not the account exists, so response timing does not reveal which one it was (BYTAN-13).
_DUMMY_PASSWORD_HASH = hash_password("bytan-dummy-password-for-constant-time-compare")


class AccountService:
    """Orchestrates account creation and login. The transaction lives here, not in the route."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def register(self, email: str, password: str) -> AccountModel:
        """Create an account. Rejects a non-SDU address before anything is stored.

        The domain rule is ``app.core.email``'s, not this module's: an email change goes through the
        same function, so the two cannot disagree about what a BYTAN account email is.
        """

        normalized_email = normalize_sdu_email(email)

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

    def authenticate(self, email: str, password: str) -> AccountModel:
        """Return the account for ``email``/``password``, or raise the one generic failure.

        Never distinguishes "no such email" from "wrong password" in what it raises, and always
        runs ``verify_password`` — against a dummy hash when the account does not exist — so a
        client cannot infer account existence from either the response or its timing.
        """

        # Normalized, but deliberately *not* domain-checked: a non-SDU address here simply
        # matches no account and gets the one generic failure below. A distinct 400 would tell a
        # caller which addresses the API considers possible (app.core.email explains this).
        normalized_email = normalize_email(email)
        account = self._session.execute(
            select(AccountModel).where(AccountModel.email == normalized_email)
        ).scalar_one_or_none()

        # An sdu account has no local hash; it is verified against the dummy so the door stays shut
        # without a timing difference.
        password_hash = (
            account.password_hash if account is not None and account.password_hash else None
        ) or _DUMMY_PASSWORD_HASH
        password_ok = verify_password(password, password_hash)

        if account is None or account.password_hash is None or not password_ok:
            raise InvalidCredentialsError(INVALID_CREDENTIALS_MESSAGE)

        return account

    def get_by_id(self, account_id: str) -> Optional[AccountModel]:
        return self._session.get(AccountModel, account_id)
