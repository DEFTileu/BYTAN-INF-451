"""Student profile API models.

No name, email or SDU student number appears here: none is stored (CLAUDE.md §11), and the
pseudonymous handle is an internal join key that the profile screen has no use for
(``docs/design/student-profile.md``, "Privacy").
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field

from app.domain.profile import CompletedCourseProgress, StudentProgress
from app.schemas.common import (
    PROFILE_EDITABLE_DESCRIPTION,
    PROFILE_SOURCE_DESCRIPTION,
    ProfileSource,
)


class CompletedCourseRead(BaseModel):
    code: str
    title: Optional[str] = Field(
        default=None,
        description="The catalog title, or null when this semester's catalog has no such course.",
    )
    credits: Optional[int] = Field(
        default=None,
        description=(
            "Credit value from the catalog. Null — not 0 — when the course is not in the catalog: "
            "BYTAN does not know its weight and does not guess one."
        ),
    )
    grade: Optional[str] = Field(
        default=None, description='As reported by the portal, e.g. "A-", "F", "IP" (in progress).'
    )
    passed: bool = Field(description="False for a failed attempt, which still counts as attempted.")
    earned_credits: int = Field(
        description=(
            "What this attempt contributes to the total: 0 unless it passed with known credits."
        )
    )

    @classmethod
    def from_domain(cls, item: CompletedCourseProgress) -> CompletedCourseRead:
        return cls(
            code=item.code,
            title=item.title,
            credits=item.credits,
            grade=item.grade,
            passed=item.passed,
            earned_credits=item.earned_credits,
        )


class StudentProfileRead(BaseModel):
    source: ProfileSource = Field(
        default=ProfileSource.BYTAN, description=PROFILE_SOURCE_DESCRIPTION
    )
    editable: bool = Field(default=True, description=PROFILE_EDITABLE_DESCRIPTION)
    program: Optional[str] = Field(
        description="Null when SDU Platform did not provide a program for an SDU account."
    )
    year: int = Field(description="Year of study, 1-based.")
    credit_limit: Optional[int] = Field(
        deprecated=True,
        description="Legacy source metadata, retained for compatibility. Not enforced by BYTAN. "
        "Null means no supplied numeric value; consult credit_limit_known.",
    )
    credit_limit_known: bool = Field(
        default=True,
        deprecated=True,
        description="Legacy metadata availability; not a validation requirement.",
    )
    earned_credits: int = Field(
        description=(
            "Sum of credits from passed courses the catalog knows. Computed in app.domain.profile; "
            "clients render it rather than summing the list themselves."
        )
    )
    passed_count: int
    failed_count: int
    completed: List[CompletedCourseRead] = Field(
        default_factory=list, description="Every attempted course, sorted by code."
    )
    unknown_codes: List[str] = Field(
        default_factory=list,
        description=(
            "Attempted codes missing from this semester's catalog. Excluded from "
            "earned_credits and listed so the total stays explainable."
        ),
    )

    @classmethod
    def from_domain(
        cls, progress: StudentProgress, source: ProfileSource = ProfileSource.BYTAN
    ) -> StudentProfileRead:
        return cls(
            source=source,
            editable=source is ProfileSource.BYTAN,
            program=progress.program,
            year=progress.year,
            credit_limit=progress.credit_limit,
            credit_limit_known=progress.credit_limit_known,
            earned_credits=progress.earned_credits,
            passed_count=progress.passed_count,
            failed_count=progress.failed_count,
            completed=[CompletedCourseRead.from_domain(item) for item in progress.completed],
            unknown_codes=list(progress.unknown_codes),
        )
