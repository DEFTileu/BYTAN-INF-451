"""The live SDU transcript is mapped without storing personal data."""

from __future__ import annotations

import pytest

from app.core.errors import DataUnavailableError
from app.repositories.sdu_platform.transcript import map_transcript


def sample_transcript():
    return {
        "source": "live_sdu",
        "fetched_at": "2026-10-07T00:00:00Z",
        "student_id": "private-upstream-identifier",
        "email": "private@example.invalid",
        "courses": [
            {
                "semester": 2,
                "course_code": "INF 201",
                "course_name": "Later Course",
                "credits": 3,
                "ects": 5,
                "grade_percent": 91,
                "letter_grade": "A-",
                "grade_point": "3.67",
                "passed": True,
                "student_id": "private-row-id",
            },
            {
                "semester": 1,
                "course_code": "MAT 102",
                "course_name": "Another Course",
                "credits": None,
                "ects": None,
                "grade_percent": None,
                "letter_grade": None,
                "grade_point": None,
                "passed": False,
            },
            {
                "semester": 1,
                "course_code": "INF 101",
                "course_name": "Example Course",
                "credits": 3,
                "ects": 5,
                "grade_percent": 91,
                "letter_grade": "A-",
                "grade_point": "3.67",
                "passed": True,
            },
        ],
    }


def test_mapper_preserves_reported_fields_without_student_identity():
    mapped = map_transcript(sample_transcript())

    assert mapped.cumulative_gpa is None
    assert mapped.total_credits is None
    assert mapped.passed_credits is None
    assert [semester.number for semester in mapped.semesters] == [1, 2]
    assert mapped.semesters[0].total_credits is None
    assert mapped.semesters[0].courses[1].ects == 5
    assert mapped.semesters[0].courses[1].grade_percent == 91
    assert mapped.semesters[0].courses[0].grade_point is None
    assert "private" not in repr(mapped)


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"courses": "wrong"},
        {"courses": [{"semester": 0, "passed": True}]},
        {"courses": [{"semester": 1, "passed": "yes"}]},
    ],
)
def test_unreadable_transcript_is_not_partially_reported(payload):
    with pytest.raises(DataUnavailableError):
        map_transcript(payload)
