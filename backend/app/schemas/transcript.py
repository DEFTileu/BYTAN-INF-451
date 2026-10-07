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
    gpa: Optional[float] = Field(
        default=None,
        description="Unknown because the live transcript endpoint does not provide semester GPA.",
    )
    total_credits: Optional[int] = Field(
        default=None,
        description="Unknown when SDU Platform does not provide a semester credit aggregate.",
    )
    passed_credits: Optional[int] = Field(
        default=None,
        description="Unknown when SDU Platform does not provide a passed credit aggregate.",
    )
    courses: List[TranscriptCourseRead]


class StudentTranscriptRead(BaseModel):
    semesters: List[TranscriptSemesterRead]
    cumulative_gpa: Optional[float] = Field(
        default=None,
        description="Unknown because the live transcript endpoint does not provide GPA.",
    )
    total_credits: Optional[int] = Field(
        default=None,
        description="Unknown when SDU Platform does not provide a transcript credit aggregate.",
    )
    passed_credits: Optional[int] = Field(
        default=None,
        description="Unknown when SDU Platform does not provide a passed credit aggregate.",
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
