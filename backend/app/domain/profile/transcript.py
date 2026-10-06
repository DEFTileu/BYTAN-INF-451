"""Normalized, read-only academic record supplied by SDU Platform."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Tuple


@dataclass(frozen=True)
class TranscriptCourse:
    code: str
    title: str
    credits: Optional[int]
    ects: Optional[int]
    grade_percent: Optional[int]
    letter_grade: Optional[str]
    grade_point: Optional[str]
    passed: bool


@dataclass(frozen=True)
class TranscriptSemester:
    number: int
    gpa: Optional[float]
    total_credits: Optional[int]
    passed_credits: Optional[int]
    courses: Tuple[TranscriptCourse, ...]


@dataclass(frozen=True)
class TranscriptRecord:
    semesters: Tuple[TranscriptSemester, ...]
    cumulative_gpa: Optional[float]
    total_credits: Optional[int]
    passed_credits: Optional[int]
