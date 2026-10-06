"""Public academic transcript contract; no student identity or raw upstream payload."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field

from app.domain.profile.transcript import TranscriptRecord


class TranscriptCourseRead(BaseModel):
    code: str
    title: str
    credits: Optional[int] = None
    ects: Optional[int] = None
    grade_percent: Optional[int] = None
    letter_grade: Optional[str] = None
    grade_point: Optional[str] = None
    passed: bool


class TranscriptSemesterRead(BaseModel):
    number: int
    gpa: Optional[float] = None
    total_credits: int = Field(
        description="SDU Platform's calculated units; may mix ECTS and internal credits."
    )
    passed_credits: int = Field(
        description="SDU Platform's calculated passed units; may mix ECTS and internal credits."
    )
    courses: List[TranscriptCourseRead]


class StudentTranscriptRead(BaseModel):
    semesters: List[TranscriptSemesterRead]
    cumulative_gpa: Optional[float] = Field(
        description="Calculated by SDU Platform, not verified as official registrar GPA."
    )
    total_credits: int = Field(
        description="SDU Platform's calculated units; may mix ECTS and internal credits."
    )
    passed_credits: int = Field(
        description="SDU Platform's calculated passed units; may mix ECTS and internal credits."
    )

    @classmethod
    def from_domain(cls, record: TranscriptRecord) -> StudentTranscriptRead:
        return cls(
            semesters=[
                TranscriptSemesterRead(
                    number=semester.number,
                    gpa=semester.gpa,
                    total_credits=semester.total_credits,
                    passed_credits=semester.passed_credits,
                    courses=[TranscriptCourseRead(**vars(course)) for course in semester.courses],
                )
                for semester in record.semesters
            ],
            cumulative_gpa=record.cumulative_gpa,
            total_credits=record.total_credits,
            passed_credits=record.passed_credits,
        )
