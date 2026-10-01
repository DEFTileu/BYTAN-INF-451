"""Sign in with SDU Platform (BYTAN-78): OAuth authorization code + PKCE, read-only scope."""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional
from urllib.parse import urlencode

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import (
    SduAccountConflictError,
    SduEmailConflictError,
    SduPlatformFailedError,
    SduPlatformStateError,
    SduPlatformUnavailableError,
    SduSignInClosedError,
)
from app.core.session_crypto import SessionCipher
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.sdu_platform import SduPlatformStateModel, SduPlatformTokenModel
from app.repositories.sdu_platform.http import SduPlatformHttp, token_expiry
from app.services.app_settings import AppSettingsStore

SDU_EMAIL_DOMAIN = "stu.sdu.edu.kz"
SDU_EMAIL_DOMAINS = ("@stu.sdu.edu.kz", "@sdu.edu.kz")
SCOPE = "data:read"
STATE_TTL = timedelta(minutes=10)
_STUDENT_NUMBER = re.compile(r"^[A-Za-z0-9._-]{1,32}$")
logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AuthorizationStart:
    url: str
    nonce: str


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def sdu_platform_available(settings: Settings, ceiling: str) -> bool:
    if ceiling != "live" or not settings.sdu_platform_client_id.strip():
        return False
    try:
        SessionCipher.from_settings(settings)
    except Exception:
        return False
    return True


def _challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


class SduPlatformAuthService:
    def __init__(
        self,
        session: Session,
        http: SduPlatformHttp,
        settings: Settings,
        ceiling: str,
        now: Callable[[], datetime] = _utcnow,
    ) -> None:
        self._session = session
        self._http = http
        self._settings = settings
        self._ceiling = ceiling
        self._now = now

    def begin(self) -> AuthorizationStart:
        cipher = self._require_available()
        now = self._now()
        self._session.execute(
            delete(SduPlatformStateModel).where(SduPlatformStateModel.expires_at <= now)
        )
        state = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(48)
        self._session.add(
            SduPlatformStateModel(
                state=state,
                encrypted_verifier=cipher.encrypt(verifier),
                nonce_hash=self._nonce_hash(nonce),
                expires_at=now + STATE_TTL,
            )
        )
        self._session.commit()
        query = urlencode(
            {
                "response_type": "code",
                "client_id": self._settings.sdu_platform_client_id,
                "redirect_uri": self._settings.sdu_platform_redirect_uri,
                "scope": SCOPE,
                "state": state,
                "code_challenge": _challenge(verifier),
                "code_challenge_method": "S256",
            }
        )
        return AuthorizationStart(url=self._http.authorize_url(query), nonce=nonce)

    def complete(self, code: str, state: str, nonce: Optional[str]) -> AccountModel:
        cipher = self._require_available()
        verifier = self._consume_state(state, nonce, cipher)
        token = self._http.exchange_code(
            code,
            verifier,
            self._settings.sdu_platform_client_id,
            self._settings.sdu_platform_redirect_uri,
        )
        identity = self._http.identity(token)
        student_id = identity.student_id
        if not _is_student_number(student_id):
            raise SduPlatformFailedError("SDU Platform returned an unusable student number.")
        ensure_sign_in_open(self._session, self._settings, student_id)
        account = find_or_create_sdu_account(self._session, student_id, identity.email)
        if identity.fullname:
            account.first_name, account.last_name = identity.fullname, None
        self._store_token(account, token, cipher)
        return account

    def _require_available(self) -> SessionCipher:
        if not sdu_platform_available(self._settings, self._ceiling):
            raise SduPlatformUnavailableError("Sign in with SDU Platform is not set up here.")
        return SessionCipher.from_settings(self._settings)

    def _nonce_hash(self, nonce: str) -> str:
        key = self._settings.secret_key.encode("utf-8")
        return hmac.new(key, nonce.encode("utf-8"), hashlib.sha256).hexdigest()

    def _consume_state(self, state: str, nonce: Optional[str], cipher: SessionCipher) -> str:
        if not state or not nonce:
            raise SduPlatformStateError("The sign-in request is not valid.")
        row = self._session.execute(
            select(SduPlatformStateModel).where(SduPlatformStateModel.state == state)
        ).scalar_one_or_none()
        if row is None:
            raise SduPlatformStateError("The sign-in request is not valid.")
        encrypted, expires_at = row.encrypted_verifier, row.expires_at

        # The nonce HMAC in the WHERE clause binds the state to its browser: another browser
        # deletes nothing and leaves the rightful owner's state intact.
        deleted = self._session.execute(
            delete(SduPlatformStateModel).where(
                SduPlatformStateModel.state == state,
                SduPlatformStateModel.nonce_hash == self._nonce_hash(nonce),
            )
        )
        self._session.commit()
        if deleted.rowcount != 1 or _aware(expires_at) <= self._now():
            raise SduPlatformStateError("The sign-in request is not valid.")
        verifier = cipher.decrypt(encrypted)
        if verifier is None:
            raise SduPlatformStateError("The sign-in request is not valid.")
        return verifier

    def _store_token(self, account: AccountModel, token: str, cipher: SessionCipher) -> None:
        encrypted = cipher.encrypt(token)
        expires_at = token_expiry(token, self._now())
        # Two concurrent sign-ins can both insert against unique(account_id); the loser retries
        # once, and its delete then removes the winner's row.
        for attempt in (1, 2):
            self._session.execute(
                delete(SduPlatformTokenModel).where(SduPlatformTokenModel.account_id == account.id)
            )
            self._session.add(
                SduPlatformTokenModel(
                    account_id=account.id, encrypted_token=encrypted, expires_at=expires_at
                )
            )
            try:
                self._session.commit()
                return
            except IntegrityError:
                self._session.rollback()
                if attempt == 2:
                    raise


def _is_student_number(value: str) -> bool:
    return _STUDENT_NUMBER.match(value) is not None


def active_platform_token(
    db: Session,
    account: AccountModel,
    settings: Settings,
    now: Optional[datetime] = None,
) -> Optional[str]:
    """The decrypted access token for ``account``, or ``None`` when missing or expired."""

    row = db.execute(
        select(SduPlatformTokenModel).where(
            SduPlatformTokenModel.account_id == account.id,
            SduPlatformTokenModel.expires_at > (now or _utcnow()),
        )
    ).scalar_one_or_none()
    if row is None:
        return None
    return SessionCipher.from_settings(settings).decrypt(row.encrypted_token)


def sdu_email(student_id: str) -> str:
    return f"{student_id.strip().lower()}@{SDU_EMAIL_DOMAIN}"


def _profile_email(profile_email: Optional[str]) -> Optional[str]:
    email = (profile_email or "").strip().lower()
    local, at, domain = email.partition("@")
    if (
        local
        and at
        and f"@{domain}" in SDU_EMAIL_DOMAINS
        and len(email) <= 255
        and not any(ch.isspace() for ch in email)
    ):
        return email
    return None


def find_or_create_sdu_account(
    session: Session, student_id: str, profile_email: Optional[str] = None
) -> AccountModel:
    """The ``sdu`` account for ``student_id``, with its e-mail kept at the student's real SDU
    address. Another account on that address is a conflict, never a merge."""

    number = student_id.strip().lower()
    email = _profile_email(profile_email)
    account = _find_by_number(session, number)
    if account is None:
        if email is None:
            logger.info("sdu_email_fallback_used")
            email = sdu_email(number)
        return _create_account(session, number, email)
    if email is not None and account.email != email:
        _correct_email(session, account, email)
    return account


def _create_account(session: Session, number: str, email: str) -> AccountModel:
    clash = _find_by_email(session, email)
    if clash is not None:
        return _adopt_or_refuse(session, clash, number)
    account = AccountModel(
        id=new_account_id(),
        email=email,
        sdu_student_number=number,
        password_hash=None,
        auth_method=AuthMethod.SDU.value,
    )
    session.add(account)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        account = _find_by_number(session, number)
        if account is None:
            clash = _find_by_email(session, email)
            if clash is None:
                raise
            return _adopt_or_refuse(session, clash, number)
    return account


def _adopt_or_refuse(session: Session, clash: AccountModel, number: str) -> AccountModel:
    """An ``sdu`` account that never got a student number is this student's; any other owner of
    the address is not."""

    if clash.auth_method != AuthMethod.SDU.value:
        raise SduAccountConflictError(
            "A BYTAN account with this address already exists. Sign in with its password."
        )
    if clash.sdu_student_number is not None:
        raise SduEmailConflictError("This e-mail already belongs to another SDU account in BYTAN.")
    clash.sdu_student_number = number
    session.commit()
    return clash


def _correct_email(session: Session, account: AccountModel, email: str) -> None:
    clash = _find_by_email(session, email)
    if clash is not None and clash.id != account.id:
        if clash.auth_method != AuthMethod.SDU.value:
            raise SduAccountConflictError(
                "A BYTAN account with this address already exists. Sign in with its password."
            )
        raise SduEmailConflictError("This e-mail already belongs to another SDU account in BYTAN.")
    account.email = email
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise SduEmailConflictError(
            "This e-mail already belongs to another SDU account in BYTAN."
        ) from None


def _find_by_number(session: Session, number: str) -> Optional[AccountModel]:
    return session.execute(
        select(AccountModel).where(AccountModel.sdu_student_number == number)
    ).scalar_one_or_none()


def _find_by_email(session: Session, email: str) -> Optional[AccountModel]:
    return session.execute(
        select(AccountModel).where(AccountModel.email == email)
    ).scalar_one_or_none()


def ensure_sign_in_open(session: Session, settings: Settings, student_id: str) -> None:
    """Admins always pass; everyone else needs the BYTAN-77 toggle open."""

    is_admin = student_id.strip().lower() in settings.admin_student_ids
    if not is_admin and not AppSettingsStore(session).sdu_sign_in_open():
        raise SduSignInClosedError("SDU sign-in is not open to students right now.")
