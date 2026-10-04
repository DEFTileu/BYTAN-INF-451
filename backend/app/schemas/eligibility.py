"""Eligibility API models.

A negative verdict is a successful 200 with reasons; an HTTP error would make "not allowed"
indistinguishable from "request broken".
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator

from app.domain.eligibility.rules import EligibilityResult, Reason
from app.schemas.common import STUDENT_ID_DESCRIPTION


class ReasonRead(BaseModel):
    code: str = Field(description="Stable snake_case reason identifier, e.g. missing_prerequisite.")
    message: str
    blocking: bool = Field(
        description="True if this reason on its own makes the course unavailable."
    )
    courses: List[str] = Field(
        default_factory=list, description="Course codes this reason refers to."
    )
    details: Dict[str, Any] = Field(default_factory=dict)

    @classmethod
    def from_domain(cls, reason: Reason) -> ReasonRead:
        return cls(
            code=reason.code.value,
            message=reason.message,
            blocking=reason.blocking,
            courses=list(reason.courses),
            details=dict(reason.details),
        )


class EligibilityRead(BaseModel):
    course_code: str
    eligible: bool
    complete: bool = Field(
        default=True, description="False when required academic data is unknown."
    )
    reasons: List[ReasonRead] = []
    missing_prerequisites: List[str] = []

    @classmethod
    def from_domain(cls, result: EligibilityResult) -> EligibilityRead:
        return cls(
            course_code=result.course_code,
            eligible=result.eligible,
            complete=result.complete,
            reasons=[ReasonRead.from_domain(r) for r in result.reasons],
            missing_prerequisites=list(result.missing_prerequisites),
        )


class EligibilityCheckRequest(BaseModel):
    course_codes: List[str] = Field(
        min_length=1,
        description="Checked in order; credits accumulate, so the course that pushes the "
        "selection over the limit is the one that gets the blocking reason.",
    )
    student_id: Optional[str] = Field(default=None, description=STUDENT_ID_DESCRIPTION)

    @field_validator("course_codes")
    @classmethod
    def _unique_courses(cls, value: List[str]) -> List[str]:
        if len(value) != len(set(value)):
            raise ValueError("course_codes must be unique")
        return value


class EligibilityCheckResponse(BaseModel):
    results: List[EligibilityRead]
