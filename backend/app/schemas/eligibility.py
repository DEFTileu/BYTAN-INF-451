"""Eligibility API models.

A negative verdict is a successful 200 with reasons; an HTTP error would make "not allowed"
indistinguishable from "request broken".
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator

from app.domain.eligibility.rules import EligibilityResult, Reason, SelectionCreditSummary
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
        description="Check each course, including whether selected co-requisites are eligible.",
    )
    student_id: Optional[str] = Field(default=None, description=STUDENT_ID_DESCRIPTION)

    @field_validator("course_codes")
    @classmethod
    def _unique_courses(cls, value: List[str]) -> List[str]:
        if len(value) != len(set(value)):
            raise ValueError("course_codes must be unique")
        return value


class SelectionCreditSummaryRead(BaseModel):
    selected_credits: int = Field(
        ge=0, description="Credits of unique known selected courses, regardless of eligibility."
    )
    credit_limit: Optional[int] = Field(
        default=None,
        ge=0,
        description="The student's semester credit limit. Null when it is not known; a missing "
        "limit is never treated as zero or unlimited.",
    )
    limit_known: bool = Field(description="False when no credit limit is known for the student.")
    exceeded_by: int = Field(ge=0, description="Known credits above the limit; zero otherwise.")
    limit_exceeded: bool = Field(description="True when known selected credits exceed the limit.")
    complete: bool = Field(description="False when unknown courses prevent a complete total.")
    unknown_course_codes: List[str] = Field(description="Unique unknown codes in selection order.")
    reasons: List[ReasonRead] = Field(description="Warnings explaining the credit assessment.")

    @classmethod
    def from_domain(cls, summary: SelectionCreditSummary) -> SelectionCreditSummaryRead:
        return cls(
            selected_credits=summary.selected_credits,
            credit_limit=summary.credit_limit,
            limit_known=summary.limit_known,
            exceeded_by=summary.exceeded_by,
            limit_exceeded=summary.limit_exceeded,
            complete=summary.complete,
            unknown_course_codes=list(summary.unknown_course_codes),
            reasons=[ReasonRead.from_domain(reason) for reason in summary.reasons],
        )


class EligibilityCheckResponse(BaseModel):
    results: List[EligibilityRead]


class SelectionEligibilityResponse(EligibilityCheckResponse):
    """The REST selection check. Model tools keep the credit-free ``EligibilityCheckResponse``."""

    credit_summary: SelectionCreditSummaryRead = Field(
        description="Advisory whole-selection credit total, independent of per-course eligibility."
    )
