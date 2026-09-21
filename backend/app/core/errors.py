"""Domain errors and the single HTTP error envelope.

A domain refusal is **not** an error. "Locked, you have not passed INF 251" is a successful
eligibility check with a negative verdict — 200 with reasons. The exceptions here are for requests
that cannot be carried out at all.
"""

from __future__ import annotations

from typing import Any, Dict, Optional


class BytanError(Exception):
    """Base class. ``code`` is stable and snake_case; the frontend may branch on it."""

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
    """The request conflicts with current state — a full section, a closed registration window."""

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
    """We do not have the data needed to answer.

    Distinct from "not found" on purpose: the assistant must be able to say "I don't have your
    transcript" rather than "no such student", and must never estimate instead.
    """

    code = "data_unavailable"
    status_code = 503
