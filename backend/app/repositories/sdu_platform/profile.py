"""The two profile-shaped SDU Platform responses: ``/auth/me`` and ``/api/sdu/profile``.

``/auth/me`` answers ``{student_id, fullname, email}`` to a ``data:read`` token.
``/api/sdu/profile`` is the parsed portal home page: free-text
fields keyed ``program``, ``status``, ``fullname`` and more, any of which may be missing. Only
``fullname`` and ``program`` are read; the e-mail is never copied out of ``/auth/me``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

from app.core.errors import SduPlatformFailedError

NAME_MAX_LENGTH = 80
PROGRAM_MAX_LENGTH = 120


@dataclass(frozen=True)
class SduIdentity:
    student_id: str
    email: Optional[str]
    fullname: Optional[str]


@dataclass(frozen=True)
class PlatformProfile:
    program: Optional[str]


def _text(value: Any, limit: int) -> Optional[str]:
    if not isinstance(value, str):
        return None
    cleaned = " ".join(value.split())[:limit].strip()
    return cleaned or None


def map_identity(body: Any) -> SduIdentity:
    student_id = body.get("student_id") if isinstance(body, dict) else None
    if not isinstance(student_id, str) or not student_id.strip():
        raise SduPlatformFailedError("SDU Platform did not identify the student.")
    return SduIdentity(
        student_id=student_id.strip(),
        email=_text(body.get("email"), 255),
        fullname=_text(body.get("fullname"), NAME_MAX_LENGTH),
    )


def map_profile(body: Any) -> PlatformProfile:
    if not isinstance(body, dict):
        raise ValueError("the SDU profile is not an object")
    return PlatformProfile(program=_text(body.get("program"), PROGRAM_MAX_LENGTH))
