"""Shared API models: the error envelope and pagination.

Field names stay snake_case; the generated TypeScript client keeps them.
"""

from __future__ import annotations

import enum
from typing import Any, Dict, Generic, List, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class ProfileSource(str, enum.Enum):
    BYTAN = "bytan"
    SDU_PLATFORM = "sdu_platform"


def profile_source_for(auth_method: str) -> ProfileSource:
    return ProfileSource.SDU_PLATFORM if auth_method == "sdu" else ProfileSource.BYTAN


PROFILE_SOURCE_DESCRIPTION = (
    '"sdu_platform" for an SDU account: name, studies and transcript are read from SDU Platform '
    'and cannot be edited here. "bytan" for an e-mail account: stored in BYTAN and editable.'
)
PROFILE_EDITABLE_DESCRIPTION = (
    "False when the source is sdu_platform; the client renders those fields read-only."
)


class ErrorDetail(BaseModel):
    code: str = Field(description="Stable snake_case identifier. Safe for the client to branch on.")
    message: str = Field(description="Human-readable English. May change between releases.")
    details: Dict[str, Any] = Field(
        default_factory=dict, description="Optional structured context."
    )


class ErrorResponse(BaseModel):
    """The envelope for every error BYTAN raises deliberately."""

    error: ErrorDetail


class Page(BaseModel, Generic[T]):
    items: List[T]
    total: int = Field(description="Total matching rows, ignoring limit and offset.")
    limit: int
    offset: int


class HealthResponse(BaseModel):
    status: str = "ok"
    environment: str
    data_source: str = Field(description='"fixture" (offline dataset) or "live" (SDU adapter).')
    version: str


#: The ``student_id`` description on every endpoint that accepts one. One string, because the rule
#: it describes (``app.services.students.StudentResolver``) is one rule — four copies would drift.
STUDENT_ID_DESCRIPTION = (
    "Which student to answer for. Omitted: the signed-in account's own student record when it has "
    "saved its studies, otherwise the fixture's default demo student (also the answer with no "
    "session). Given: a fixture (synthetic) student by handle. A stored student's handle is "
    "honoured only for that student's own signed-in account; for anyone else it is a 404 exactly "
    "like an unknown handle."
)
