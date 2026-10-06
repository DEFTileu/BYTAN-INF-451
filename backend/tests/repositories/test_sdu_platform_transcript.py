"""The SDU transcript endpoint exposes only synthetic academic data."""

from __future__ import annotations

import pytest

from app.core.errors import DataUnavailableError
from app.repositories.sdu_platform.transcript import map_transcript


def sample_transcript():
    return {
        "student_id": "private-upstream-identifier",
        "email": "private@example.invalid",
        "semesters": [
            {
                "semester": 1,
                "gpa": 3.23,
                "total_credits": 8,
                "passed_credits": 8,
                "courses": [
                    {
                        "course_code": "INF 101",
                        "course_name": "Example Course",
                        "credits": 3,
                        "ects": 5,
                        "grade_percent": 91,
                        "letter_grade": "A-",
                        "grade_point": "3.67",
                        "passed": True,
                        "student_id": "private-row-id",
                    },
                    {
                        "course_code": "MAT 102",
                        "course_name": "Another Course",
                        "credits": None,
                        "ects": None,
                        "grade_percent": None,
                        "letter_grade": None,
                        "grade_point": None,
                        "passed": False,
                    },
                ],
            }
        ],
        "cumulative_gpa": 3.23,
        "total_credits": 8,
        "passed_credits": 8,
    }


def test_mapper_preserves_reported_fields_without_student_identity():
    mapped = map_transcript(sample_transcript())

    assert mapped.cumulative_gpa == 3.23
    assert mapped.semesters[0].courses[0].ects == 5
    assert mapped.semesters[0].courses[0].grade_percent == 91
    assert mapped.semesters[0].courses[1].grade_point is None
    assert "private" not in repr(mapped)


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"semesters": "wrong"},
        {"semesters": [{"semester": 1, "courses": {}}]},
        {"semesters": [{"semester": 0, "courses": [], "total_credits": 0, "passed_credits": 0}]},
    ],
)
def test_unreadable_transcript_is_not_partially_reported(payload):
    with pytest.raises(DataUnavailableError):
        map_transcript(payload)
