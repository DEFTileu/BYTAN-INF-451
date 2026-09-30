"""Sign in with the SDU portal (BYTAN-73).

The SDU password lives only in the arguments of a call: it is forwarded to the portal and never
stored, logged or put in an exception. What is kept is the portal's PHPSESSID, Fernet-encrypted with
a TTL. When the TTL passes the student signs in again; there is no silent re-login.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import (
    InvalidCredentialsError,
    SduAccountConflictError,
    SduSessionExpiredError,
    SduSourceDisabledError,
)
from app.core.session_crypto import SessionCipher
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.portal import PortalChallengeModel, PortalSessionModel
from app.repositories.sdu.anonymize import anonymize_student_id
from app.repositories.sdu.portal.auth import LoginOutcome, PortalAuth
from app.repositories.sdu.portal.http import PortalHttp

SDU_EMAIL_DOMAIN = "stu.sdu.edu.kz"

#: One wording for wrong credentials, a wrong code, an expired or reused challenge.
INVALID_SDU_CREDENTIALS_MESSAGE = "Incorrect student number, password or code."


@dataclass(frozen=True)
class SduLoginResult:
    account: Optional[AccountModel] = None
    challenge_id: Optional[str] = None

    @property
    def requires_2fa(self) -> bool:
        return self.challenge_id is not None


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def sdu_email(student_id: str) -> str:
    return f"{student_id.strip().lower()}@{SDU_EMAIL_DOMAIN}"


class SduAuthService:
    def __init__(
        self,
        session: Session,
        portal_http: PortalHttp,
        settings: Settings,
        ceiling: str,
        now: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._session = session
        self._portal = PortalAuth(portal_http)
        self._settings = settings
        self._ceiling = ceiling
        self._now = now

    def login(self, student_id: str, password: str) -> SduLoginResult:
        cipher = self._require_open_door()
        result = self._portal.login(student_id, password)

        if result.outcome is LoginOutcome.REJECTED:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)
        assert result.phpsessid is not None

        if result.outcome is LoginOutcome.NEEDS_2FA:
            return SduLoginResult(
                challenge_id=self._open_challenge(student_id, result.phpsessid, cipher)
            )
        return SduLoginResult(account=self._complete(student_id, result.phpsessid, cipher))

    def verify(self, challenge_id: str, student_id: str, password: str, code: str) -> AccountModel:
        cipher = self._require_open_door()
        phpsessid = self._consume_challenge(challenge_id, student_id, cipher)
        if phpsessid is None:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)

        result = self._portal.verify(student_id, password, code, phpsessid)
        if result.outcome is not LoginOutcome.SIGNED_IN or result.phpsessid is None:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)
        return self._complete(student_id, result.phpsessid, cipher)

    def _require_open_door(self) -> SessionCipher:
        if self._ceiling != "live":
            raise SduSourceDisabledError(
                "SDU portal sign-in is disabled in this deployment (BYTAN_DATA_SOURCE=fixture)."
            )
        return SessionCipher.from_settings(self._settings)

    def _open_challenge(self, student_id: str, phpsessid: str, cipher: SessionCipher) -> str:
        now = self._now()
        self._session.execute(
            delete(PortalChallengeModel).where(PortalChallengeModel.expires_at <= now)
        )
        challenge_id = secrets.token_urlsafe(32)
        self._session.add(
            PortalChallengeModel(
                id=challenge_id,
                student_hash=anonymize_student_id(student_id),
                encrypted_phpsessid=cipher.encrypt(phpsessid),
                expires_at=now + timedelta(minutes=self._settings.sdu_challenge_ttl_minutes),
            )
        )
        self._session.commit()
        return challenge_id

    def _consume_challenge(
        self, challenge_id: str, student_id: str, cipher: SessionCipher
    ) -> Optional[str]:
        """Single use: the row is deleted whether or not the code later turns out to be right, so
        a wrong guess needs a fresh sign-in (and a fresh e-mailed code)."""

        row = self._session.get(PortalChallengeModel, challenge_id)
        if row is None:
            return None
        self._session.delete(row)
        self._session.commit()

        expires_at = row.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        bound = secrets.compare_digest(row.student_hash, anonymize_student_id(student_id))
        if expires_at <= self._now() or not bound:
            return None
        return cipher.decrypt(row.encrypted_phpsessid)

    def _complete(self, student_id: str, phpsessid: str, cipher: SessionCipher) -> AccountModel:
        account = self._account_for(student_id)
        self._session.execute(
            delete(PortalSessionModel).where(PortalSessionModel.account_id == account.id)
        )
        self._session.add(
            PortalSessionModel(
                account_id=account.id,
                encrypted_phpsessid=cipher.encrypt(phpsessid),
                expires_at=self._now() + timedelta(minutes=self._settings.sdu_session_ttl_minutes),
            )
        )
        self._session.commit()
        return account

    def _account_for(self, student_id: str) -> AccountModel:
        email = sdu_email(student_id)
        account = self._find(email)
        if account is None:
            account = AccountModel(
                id=new_account_id(),
                email=email,
                password_hash=None,
                auth_method=AuthMethod.SDU.value,
            )
            self._session.add(account)
            try:
                self._session.commit()
            except IntegrityError:
                self._session.rollback()
                account = self._find(email)
        if account is None or account.auth_method != AuthMethod.SDU.value:
            raise SduAccountConflictError(
                "A BYTAN account with this address already exists. Sign in with its password."
            )
        return account

    def _find(self, email: str) -> Optional[AccountModel]:
        return self._session.execute(
            select(AccountModel).where(AccountModel.email == email)
        ).scalar_one_or_none()


def active_portal_session(
    db: Session,
    account: AccountModel,
    settings: Optional[Settings] = None,
    now: Optional[datetime] = None,
) -> Optional[str]:
    """The decrypted PHPSESSID for ``account``, or ``None`` when missing or past its TTL."""

    if settings is None:
        from app.core.config import get_settings

        settings = get_settings()
    row = db.execute(
        select(PortalSessionModel).where(
            PortalSessionModel.account_id == account.id,
            PortalSessionModel.expires_at > (now or _utcnow()),
        )
    ).scalar_one_or_none()
    if row is None:
        return None
    return SessionCipher.from_settings(settings).decrypt(row.encrypted_phpsessid)


def ensure_portal_session(
    db: Session, account: Optional[AccountModel], ceiling: str, settings: Settings
) -> None:
    """Raise 401 ``sdu_session_expired`` for an ``sdu`` account whose portal session is gone."""

    if account is None or account.auth_method != AuthMethod.SDU.value or ceiling != "live":
        return
    if active_portal_session(db, account, settings) is None:
        raise SduSessionExpiredError("Your SDU session has expired. Sign in again.")
