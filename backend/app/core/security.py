"""Password hashing.

``bcrypt`` truncates its input at 72 bytes and silently ignores anything past that — two
passwords that share the same first 72 bytes would otherwise hash identically. We pre-hash the
password with SHA-256 (a fixed-size 32-byte digest, hex-encoded to 64 ASCII bytes) before handing
it to bcrypt, so the full password always participates in the hash regardless of its length, and
we never have to reject or silently truncate a long passphrase. This is the same "pre-hash, then
bcrypt" approach Django and several other frameworks use for the same reason.

``hash_password`` is used when a local password is set. ``verify_password`` is exported now so
BYTAN-13 (login/sessions) can use it without reshaping this module.
"""

from __future__ import annotations

import hashlib

import bcrypt

_BCRYPT_ROUNDS = 12


def _prehash(password: str) -> bytes:
    """Collapse the password to a fixed 64-byte digest before bcrypt sees it.

    Encoding the password as UTF-8 first means a long passphrase in any script contributes its
    full content to the hash, not just its first 72 raw bytes.
    """

    return hashlib.sha256(password.encode("utf-8")).hexdigest().encode("ascii")


def hash_password(password: str) -> str:
    """Hash ``password`` with bcrypt. Returns an opaque string safe to store in the database."""

    salt = bcrypt.gensalt(rounds=_BCRYPT_ROUNDS)
    digest = bcrypt.hashpw(_prehash(password), salt)
    return digest.decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    """Check ``password`` against a hash produced by :func:`hash_password`.

    Never raises on a malformed stored hash — a corrupt or foreign hash format is a failed
    verification, not a server error.
    """

    try:
        return bcrypt.checkpw(_prehash(password), password_hash.encode("ascii"))
    except (ValueError, TypeError):
        return False
