"""Anonymization for anything the SDU adapter writes to disk.

Only this module decides how a real SDU account reference becomes the pseudonymous handle that
ends up in a fixture (CLAUDE.md §11, ``fixtures/README.md``). No raw identifier — a student
number, an email, a full name — may reach a written fixture; every caller in this package routes
through here rather than inventing its own scheme.
"""

from __future__ import annotations

import hmac
from hashlib import sha256

from app.core.config import get_settings

_PREFIX = "student-"
_DIGEST_LENGTH = 16
# Domain-separates this HMAC from any other use of the app secret (e.g. session signing in
# app.core.session), so the two never operate over the same message space.
_DOMAIN = b"bytan-sdu-anonymize:v1:"


def anonymize_student_id(raw_reference: str, *, pepper: str | None = None) -> str:
    """Turn a real SDU account reference into a pseudonymous handle.

    ``raw_reference`` can be anything that identifies the developer's own account for this
    export run — an SDU email, a portal username, a student number. It is hashed and then
    discarded: this function never returns it, logs it, or writes it anywhere.

    This repo (and any fixture it produces) is meant to become public course material
    (``fixtures/README.md``), and SDU account references follow a small, guessable pattern
    (``firstname.lastname@sdu.edu``). A bare hash is dictionary-attackable against the public
    student directory, so this keys the hash with the app's secret (``Settings.secret_key`` —
    never committed, see ``.env.example``) via HMAC rather than hashing the reference alone.
    ``pepper`` overrides the configured secret for testing; production callers should not pass
    it and let it default to the real app secret.

    The result is deterministic for a given (reference, pepper) pair — re-running an export for
    the same account keeps referring to the same synthetic student — but one-way: the reference
    cannot be recovered from the handle without also knowing the secret.
    """
    if not raw_reference or not raw_reference.strip():
        raise ValueError("a non-empty student reference is required to derive a synthetic id")

    key = (pepper if pepper is not None else get_settings().secret_key).encode("utf-8")
    message = _DOMAIN + raw_reference.strip().encode("utf-8")
    digest = hmac.new(key, message, sha256).hexdigest()
    return f"{_PREFIX}{digest[:_DIGEST_LENGTH]}"
