"""Domain errors and the single HTTP error envelope.

A domain refusal is not an error: "locked, you have not passed INF 251" is a 200 with reasons.
These exceptions are for requests that cannot be carried out at all.
"""

from __future__ import annotations

from typing import Any, Dict, Optional


class BytanError(Exception):
    """``code`` is stable and snake_case; the frontend may branch on it."""

    code = "internal_error"
    status_code = 500

    def __init__(self, message: str, details: Optional[Dict[str, Any]] = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class NotFoundError(BytanError):
    code = "not_found"
    status_code = 404


class ValidationError(BytanError):
    code = "validation_error"
    status_code = 400


class ConflictError(BytanError):
    """The request conflicts with current state: a full section, a closed window."""

    code = "conflict"
    status_code = 409


class EmailAlreadyRegisteredError(ConflictError):
    """Registration was attempted for an email that already has an account."""

    code = "email_already_registered"


class InvalidCredentialsError(BytanError):
    """Login failed. Deliberately the same for "no such email" and "wrong password" — the API
    must never reveal which one it was (CLAUDE.md §11, BYTAN-13).
    """

    code = "invalid_credentials"
    status_code = 401


class NotAuthenticatedError(BytanError):
    """The request has no valid session — the cookie is missing, malformed, or expired."""

    code = "not_authenticated"
    status_code = 401


class DataUnavailableError(BytanError):
    """We lack the data to answer.

    Distinct from "not found": the assistant says "I don't have your transcript", never estimates.
    """

    code = "data_unavailable"
    status_code = 503


class SduSourceDisabledError(BytanError):
    """An ``sdu`` account made a request while ``BYTAN_DATA_SOURCE=fixture`` (offline ceiling)."""

    code = "sdu_source_disabled"
    status_code = 403


class SduSignInClosedError(BytanError):
    """SDU sign-in is closed to students by an admin (BYTAN-77) and the caller is not an admin."""

    code = "sdu_sign_in_closed"
    status_code = 403


class RegistrationClosedError(BytanError):
    """E-mail registration was attempted while an SDU sign-in door is available (BYTAN-83)."""

    code = "registration_closed"
    status_code = 403


class AdminRequiredError(BytanError):
    code = "admin_required"
    status_code = 403


class SduSessionExpiredError(NotAuthenticatedError):
    """The SDU Platform token is missing or expired; the student must sign in again."""

    code = "sdu_session_expired"


class SduManagedProfileError(ConflictError):
    """The name or studies of an SDU account come from SDU Platform and cannot be edited here."""

    code = "sdu_profile_read_only"


class SduTranscriptAccountRequiredError(BytanError):
    """The live transcript is available only to an SDU-authenticated account."""

    code = "sdu_account_required"
    status_code = 403


class SduAccountConflictError(ConflictError):
    """The SDU e-mail already belongs to a local account. Never merged silently."""

    code = "local_account_exists"


class SduEmailConflictError(ConflictError):
    """The student's SDU e-mail already belongs to another SDU account. Never merged silently."""

    code = "sdu_email_conflict"


class SduSessionKeyMissingError(BytanError):
    """``SDU_SESSION_KEY`` is absent or not a valid Fernet key while SDU sign-in is on."""

    code = "sdu_session_key_missing"
    status_code = 500


class SduPlatformUnavailableError(BytanError):
    """SDU Platform sign-in is not configured here (offline ceiling, no key or no client id)."""

    code = "sdu_platform_unavailable"
    status_code = 403


class SduPlatformDeniedError(BytanError):
    """The student declined access on SDU Platform's consent screen."""

    code = "sdu_platform_denied"
    status_code = 403


class SduPlatformStateError(BytanError):
    """The OAuth state is unknown, spent, expired or was started in another browser."""

    code = "sdu_platform_state_invalid"
    status_code = 400


class SduPlatformFailedError(BytanError):
    """SDU Platform answered with an error or could not be reached during sign-in."""

    code = "sdu_platform_failed"
    status_code = 502


class AssistantRateLimitedError(BytanError):
    """A paid-model quota (per account, per IP or concurrent requests) is used up; retry later."""

    code = "assistant_rate_limited"
    status_code = 429

    def __init__(self, message: str, retry_after: int) -> None:
        super().__init__(message, {"retry_after_seconds": retry_after})
        self.retry_after = retry_after


class AssistantBudgetExhaustedError(BytanError):
    """The deployment's paid-model budget ceiling is reached; no further paid calls are issued."""

    code = "assistant_budget_exhausted"
    status_code = 503
