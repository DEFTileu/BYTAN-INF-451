"""Password hashing: never plain text, always verifiable, never predictable."""

from __future__ import annotations

from app.core.security import hash_password, verify_password


def test_hash_is_not_the_plaintext_password():
    hashed = hash_password("correct-horse-battery-staple")

    assert hashed != "correct-horse-battery-staple"
    assert "correct-horse-battery-staple" not in hashed


def test_same_password_hashes_to_different_values():
    """Salted: two accounts with the same password must not share a stored hash."""

    first = hash_password("same-password")
    second = hash_password("same-password")

    assert first != second


def test_verify_succeeds_for_the_right_password():
    hashed = hash_password("correct-horse-battery-staple")

    assert verify_password("correct-horse-battery-staple", hashed) is True


def test_verify_fails_for_a_wrong_password():
    hashed = hash_password("correct-horse-battery-staple")

    assert verify_password("wrong-password", hashed) is False


def test_verify_fails_for_a_malformed_hash_without_raising():
    assert verify_password("anything", "not-a-real-bcrypt-hash") is False


def test_a_password_longer_than_bcrypts_72_byte_limit_is_hashed_in_full():
    """Regression guard for bcrypt's silent 72-byte truncation.

    Without the SHA-256 pre-hash in app.core.security, two passwords that agree on their first 72
    bytes but differ afterwards would verify as equal. They must not.
    """

    long_password = "x" * 100
    hashed = hash_password(long_password)

    assert verify_password(long_password, hashed) is True
    assert verify_password(long_password[:72] + "DIFFERENT-TAIL", hashed) is False
