import pytest
from cryptography.fernet import Fernet

from app.core.config import Settings
from app.core.errors import SduSessionKeyMissingError
from app.core.session_crypto import SessionCipher, assert_sdu_session_key


def test_round_trip_and_ciphertext_differs():
    cipher = SessionCipher(Fernet.generate_key().decode())

    token = cipher.encrypt("abc123")

    assert token != "abc123"
    assert cipher.decrypt(token) == "abc123"


def test_a_token_from_another_key_decrypts_to_none():
    token = SessionCipher(Fernet.generate_key().decode()).encrypt("abc")

    assert SessionCipher(Fernet.generate_key().decode()).decrypt(token) is None


def test_missing_key_is_a_clear_error():
    with pytest.raises(SduSessionKeyMissingError):
        SessionCipher("")


def test_startup_check_only_applies_to_live():
    assert_sdu_session_key(Settings(_env_file=None, bytan_data_source="fixture"))
    with pytest.raises(SduSessionKeyMissingError):
        assert_sdu_session_key(Settings(_env_file=None, bytan_data_source="live"))
