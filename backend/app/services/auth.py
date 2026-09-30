"""Account use cases.

Local e-mail login (BYTAN-13) against our own ``accounts`` table. There is no self-registration
(BYTAN-76). Nothing is written to the live SDU portal (CLAUDE.md §4, §6).

Settings changes made by an already-signed-in student live in ``app.services.account``; both
modules share one generic credentials message (:data:`INVALID_CREDENTIALS_MESSAGE`).
"""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.email import normalize_email
from app.core.errors import InvalidCredentialsError
from app.core.security import hash_password, verify_password
from app.models.account import AccountModel

#: The one wording for a failed credentials check, shared with ``app.services.account`` so a failed
#: settings check and a failed login are indistinguishable (BYTAN-13). It names both fields on
#: purpose: a message that named only the wrong one would be the leak this exists to prevent.
INVALID_CREDENTIALS_MESSAGE = "Incorrect email or password."

#: Computed once, at import time, from a password nobody's account can ever hash to. Verifying
#: against this on an unknown email keeps the login code path doing the same bcrypt work whether
#: or not the account exists, so response timing does not reveal which one it was (BYTAN-13).
_DUMMY_PASSWORD_HASH = hash_password("bytan-dummy-password-for-constant-time-compare")


class AccountService:
    """Orchestrates local login. The transaction lives here, not in the route."""

    def __init__(self, session: Session) -> None:
        self._session = session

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
