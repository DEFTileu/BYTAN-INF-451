"""Fernet encryption at rest for SDU Platform tokens and OAuth verifiers."""

from __future__ import annotations

from typing import Optional

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import Settings
from app.core.errors import SduSessionKeyMissingError


def assert_sdu_session_key(settings: Settings) -> None:
    """Fail at startup when ``live`` has no usable key."""

    if settings.bytan_data_source == "live":
        SessionCipher.from_settings(settings)


class SessionCipher:
    def __init__(self, key: str) -> None:
        try:
            self._fernet = Fernet(key.encode("ascii"))
        except (ValueError, TypeError, UnicodeEncodeError):
            raise SduSessionKeyMissingError(
                "SDU_SESSION_KEY is missing or not a valid Fernet key. Generate one with "
                '`python -c "from cryptography.fernet import Fernet; '
                'print(Fernet.generate_key().decode())"`.'
            ) from None

    @classmethod
    def from_settings(cls, settings: Settings) -> SessionCipher:
        return cls(settings.sdu_session_key)

    def encrypt(self, plaintext: str) -> str:
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")

    def decrypt(self, token: str) -> Optional[str]:
        """``None`` when the token was not produced by this key (rotated key, corrupt row)."""

        try:
            return self._fernet.decrypt(token.encode("ascii")).decode("utf-8")
        except (InvalidToken, ValueError):
            return None
