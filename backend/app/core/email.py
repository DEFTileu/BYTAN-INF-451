"""The one backend rule for what an account email is and how it is stored.

BYTAN accounts belong to SDU students, so an account email must be an ``@sdu.edu.kz`` address.
The frontend already refuses anything else in both auth forms (BYTAN-53,
``frontend/src/features/auth/RegisterForm.tsx``, ``LoginForm.tsx``) — but a form check is a
courtesy, not a rule: the API is reachable without it. This module is the server-side half, and
it is deliberately the *only* copy in the backend, so registration (``app.services.auth``) and an
email change (``app.services.account``) can never drift apart.

Normalization and validation are separate functions on purpose:

* **Login normalizes but does not validate.** A non-SDU email at ``/auth/login`` matches no
  account and therefore gets the same generic ``invalid_credentials`` as any other wrong input —
  adding a distinct 400 there would hand a client a way to probe which emails the API considers
  possible, which is exactly what BYTAN-13 set out to avoid.
* **Registration and an email change validate**, because they decide what gets *stored*.
"""

from __future__ import annotations

from app.core.errors import ValidationError

#: Without the ``@``; ``normalize_email`` lower-cases before comparing, so this stays lower-case.
SDU_EMAIL_DOMAIN = "sdu.edu.kz"

#: The message the API returns for a non-SDU address. Worded exactly as the two auth forms word it
#: (``docs/design/auth-register-login.md``), so a student who bypasses the form is not told
#: something different from a student who does not.
NOT_AN_SDU_EMAIL_MESSAGE = f"Use an @{SDU_EMAIL_DOMAIN} email address."


def normalize_email(email: str) -> str:
    """The stored form of ``email``: trimmed and lower-cased.

    ``accounts.email`` carries a unique index, and that index compares bytes — so normalizing is
    what makes "already registered" case-insensitive. Every write and every lookup goes through
    here; nothing compares a raw request value against the column.
    """

    return email.strip().lower()


def normalize_sdu_email(email: str) -> str:
    """Normalize ``email`` and require the SDU domain.

    Raises :class:`app.core.errors.ValidationError` (a 400 in the shared error envelope) rather
    than relying on a Pydantic constraint, so registration and an email change return the same
    code, the same envelope and the same message for the same mistake. A Pydantic pattern would
    produce a 422 with FastAPI's own validation shape instead.
    """

    normalized = normalize_email(email)
    if not normalized.endswith(f"@{SDU_EMAIL_DOMAIN}"):
        raise ValidationError(NOT_AN_SDU_EMAIL_MESSAGE, details={"field": "email"})
    return normalized
