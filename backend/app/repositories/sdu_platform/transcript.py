"""Map only permitted academic fields from SDU Platform's transcript response."""

from __future__ import annotations

from typing import Any, Optional

from app.core.errors import DataUnavailableError
from app.domain.profile.transcript import (
    TranscriptCourse,
    TranscriptRecord,
    TranscriptSemester,
)


def _invalid() -> DataUnavailableError:
    return DataUnavailableError("SDU Platform returned an unreadable transcript.")


def _integer(value: Any, *, optional: bool = False) -> Optional[int]:
    if value is None and optional:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise _invalid()
    return value


def _text(value: Any, *, optional: bool = False) -> Optional[str]:
    if value is None and optional:
        return None
    if not isinstance(value, str):
        raise _invalid()
    cleaned = " ".join(value.split())
    if not cleaned and not optional:
        raise _invalid()
    return cleaned[:200] or None


def map_transcript(payload: Any) -> TranscriptRecord:
    if not isinstance(payload, dict) or not isinstance(payload.get("courses"), list):
        raise _invalid()
    grouped = {}
    for row in payload["courses"]:
        if not isinstance(row, dict) or not isinstance(row.get("passed"), bool):
            raise _invalid()
        number = _integer(row.get("semester"))
        if number < 1:
            raise _invalid()
        grouped.setdefault(number, []).append(
            TranscriptCourse(
                code=_text(row.get("course_code")),
                title=_text(row.get("course_name")),
                credits=_integer(row.get("credits"), optional=True),
                ects=_integer(row.get("ects"), optional=True),
                grade_percent=_integer(row.get("grade_percent"), optional=True),
                letter_grade=_text(row.get("letter_grade"), optional=True),
                grade_point=_text(row.get("grade_point"), optional=True),
                passed=row["passed"],
            )
        )
    semesters = tuple(
        TranscriptSemester(
            number=number,
            gpa=None,
            total_credits=None,
            passed_credits=None,
            courses=tuple(grouped[number]),
        )
        for number in sorted(grouped)
    )
    return TranscriptRecord(
        semesters=semesters,
        cumulative_gpa=None,
        total_credits=None,
        passed_credits=None,
    )
