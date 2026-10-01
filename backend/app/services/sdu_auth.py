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
    SduSignInClosedError,
    SduSourceDisabledError,
)
from app.core.session_crypto import SessionCipher
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.portal import PortalChallengeModel, PortalSessionModel
from app.repositories.sdu.anonymize import anonymize_student_id
from app.repositories.sdu.portal.auth import LoginOutcome, PortalAuth
from app.repositories.sdu.portal.http import PortalHttp
from app.services.app_settings import AppSettingsStore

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


def sdu_student_number(email: str) -> Optional[str]:
    """The student number inside an ``sdu_email`` address, or ``None`` for any other address."""

    local, _, domain = email.strip().lower().partition("@")
    return local if domain == SDU_EMAIL_DOMAIN and local else None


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
        cipher = self._require_open_door(student_id)
        result = self._portal.login(student_id, password)

        if result.outcome is LoginOutcome.REJECTED:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)
        if result.phpsessid is None:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)

        if result.outcome is LoginOutcome.NEEDS_2FA:
            return SduLoginResult(
                challenge_id=self._open_challenge(student_id, result.phpsessid, cipher)
            )
        return SduLoginResult(account=self._complete(student_id, result.phpsessid, cipher))

    def verify(self, challenge_id: str, student_id: str, password: str, code: str) -> AccountModel:
        cipher = self._require_open_door(student_id)
        phpsessid = self._consume_challenge(challenge_id, student_id, cipher)
        if phpsessid is None:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)

        result = self._portal.verify(student_id, password, code, phpsessid)
        if result.outcome is not LoginOutcome.SIGNED_IN or result.phpsessid is None:
            raise InvalidCredentialsError(INVALID_SDU_CREDENTIALS_MESSAGE)
        return self._complete(student_id, result.phpsessid, cipher)

    def _require_open_door(self, student_id: str) -> SessionCipher:
        if self._ceiling != "live":
            raise SduSourceDisabledError(
                "SDU portal sign-in is disabled in this deployment (BYTAN_DATA_SOURCE=fixture)."
            )
        # Decided before any portal call: a portal login sends the student a 2FA e-mail.
        ensure_sign_in_open(self._session, self._settings, student_id)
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
        row = self._session.execute(
            select(PortalChallengeModel).where(PortalChallengeModel.id == challenge_id)
        ).scalar_one_or_none()
        if row is None:
            return None
        encrypted, expires_at = row.encrypted_phpsessid, row.expires_at

        # The HMAC in the WHERE clause binds the challenge to its student; a different student
        # id deletes nothing and leaves the rightful owner's challenge intact.
        deleted = self._session.execute(
            delete(PortalChallengeModel).where(
                PortalChallengeModel.id == challenge_id,
                PortalChallengeModel.student_hash == anonymize_student_id(student_id),
            )
        )
        self._session.commit()
        if deleted.rowcount != 1:
            return None

        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at <= self._now():
            return None
        return cipher.decrypt(encrypted)

    def _complete(self, student_id: str, phpsessid: str, cipher: SessionCipher) -> AccountModel:
        account = find_or_create_sdu_account(self._session, student_id)
        encrypted = cipher.encrypt(phpsessid)
        expires_at = self._now() + timedelta(minutes=self._settings.sdu_session_ttl_minutes)
        # Two concurrent sign-ins can both insert against unique(account_id); the loser retries
        # once, and its delete then removes the winner's row.
        for attempt in (1, 2):
            self._session.execute(
                delete(PortalSessionModel).where(PortalSessionModel.account_id == account.id)
            )
            self._session.add(
                PortalSessionModel(
                    account_id=account.id, encrypted_phpsessid=encrypted, expires_at=expires_at
                )
            )
            try:
                self._session.commit()
                break
            except IntegrityError:
                self._session.rollback()
                if attempt == 2:
                    raise
        return account


def find_or_create_sdu_account(session: Session, student_id: str) -> AccountModel:
    """The ``sdu`` account for ``student_id``; a local account on that e-mail is a conflict."""

    email = sdu_email(student_id)
    account = _find_account(session, email)
    if account is None:
        account = AccountModel(
            id=new_account_id(),
            email=email,
            password_hash=None,
            auth_method=AuthMethod.SDU.value,
        )
        session.add(account)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            account = _find_account(session, email)
    if account is None or account.auth_method != AuthMethod.SDU.value:
        raise SduAccountConflictError(
            "A BYTAN account with this address already exists. Sign in with its password."
        )
    return account


def _find_account(session: Session, email: str) -> Optional[AccountModel]:
    return session.execute(
        select(AccountModel).where(AccountModel.email == email)
    ).scalar_one_or_none()


def ensure_sign_in_open(session: Session, settings: Settings, student_id: str) -> None:
    """Admins always pass; everyone else needs the BYTAN-77 toggle open."""

    is_admin = student_id.strip().lower() in settings.admin_student_ids
    if not is_admin and not AppSettingsStore(session).sdu_sign_in_open():
        raise SduSignInClosedError("SDU sign-in is not open to students right now.")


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
