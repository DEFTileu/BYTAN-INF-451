"""Who administers BYTAN, and the settings only they may change (BYTAN-77)."""

from __future__ import annotations

from dataclasses import dataclass

from app.core.config import Settings
from app.core.errors import SduSessionKeyMissingError
from app.core.session_crypto import SessionCipher
from app.models.account import AccountModel, AuthMethod
from app.services.app_settings import AppSettingsStore
from app.services.sdu_platform_auth import sdu_student_number


@dataclass(frozen=True)
class AdminPolicy:
    settings: Settings

    def is_admin(self, account: AccountModel) -> bool:
        if account.auth_method != AuthMethod.SDU.value:
            return False
        number = sdu_student_number(account.email)
        return number is not None and number in self.settings.admin_student_ids


@dataclass(frozen=True)
class AdminSettingsView:
    sdu_sign_in_open: bool
    data_source: str
    sdu_key_configured: bool


class AdminSettingsService:
    def __init__(self, store: AppSettingsStore, settings: Settings, ceiling: str) -> None:
        self._store = store
        self._settings = settings
        self._ceiling = ceiling

    def read(self) -> AdminSettingsView:
        return AdminSettingsView(
            sdu_sign_in_open=self._store.sdu_sign_in_open(),
            data_source=self._ceiling,
            sdu_key_configured=_key_is_valid(self._settings.sdu_session_key),
        )

    def set_sdu_sign_in_open(self, is_open: bool) -> AdminSettingsView:
        self._store.set_sdu_sign_in_open(is_open)
        return self.read()


def _key_is_valid(key: str) -> bool:
    try:
        SessionCipher(key)
    except SduSessionKeyMissingError:
        return False
    return True
