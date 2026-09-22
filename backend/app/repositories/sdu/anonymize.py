"""Anonymization for anything the SDU adapter writes to disk.

Only this module decides how a real SDU account reference becomes the pseudonymous handle that
ends up in a fixture (CLAUDE.md §11, ``fixtures/README.md``). No raw identifier — a student
number, an email, a full name — may reach a written fixture; every caller in this package routes
through here rather than inventing its own scheme.
"""

from __future__ import annotations

import hashlib

_PREFIX = "student-"
_DIGEST_LENGTH = 8


def anonymize_student_id(raw_reference: str) -> str:
    """Turn a real SDU account reference into a pseudonymous handle.

    ``raw_reference`` can be anything that identifies the developer's own account for this
    export run — an SDU email, a portal username, a student number. It is hashed and then
    discarded: this function never returns it, logs it, or writes it anywhere. The result is
    deterministic (the same reference always yields the same handle, so re-running an export
    for the same account keeps referring to the same synthetic student across runs) but
    one-way — the reference cannot be recovered from the handle.
    """
    if not raw_reference or not raw_reference.strip():
        raise ValueError("a non-empty student reference is required to derive a synthetic id")

    digest = hashlib.sha256(raw_reference.strip().encode("utf-8")).hexdigest()
    return f"{_PREFIX}{digest[:_DIGEST_LENGTH]}"
