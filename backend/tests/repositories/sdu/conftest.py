"""A small, entirely invented raw transcript payload, same shape as the real portal export.

Never the real ``fixtures/local/transcript-raw.json`` — that file is gitignored and must never
be committed (CLAUDE.md §11). This mirrors its shape closely enough to exercise every branch the
parser has to handle: a passed course, a failed course, an in-progress ("IP") course, a
not-yet-attempted course with a concrete code and a sections action (a real study-plan entry),
a not-yet-attempted course with an elective_action but a placeholder code (must be excluded from
both courses and study plan), and a future course with neither action populated (not yet
actionable).
"""

from __future__ import annotations

from typing import Any, Dict

import pytest


@pytest.fixture
def raw_transcript() -> Dict[str, Any]:
    return {
        "total": 6,
        "passed": 2,
        "not_passed": 4,
        "courses": [
            {
                "id": 1,
                "semester": 1,
                "course_code": "CSS 105",
                "course_name": "Fundamentals of Programming",
                "credits": 3,
                "ects": 5,
                "grade": "A-",
                "passed": True,
                "course_type": "mandatory",
                "elective_group": None,
                "sections_action": None,
                "elective_action": None,
            },
            {
                "id": 2,
                "semester": 1,
                "course_code": "MDE 190",
                "course_name": "Foreign language 1",
                "credits": 3,
                "ects": 5,
                "grade": "B",
                "passed": True,
                "course_type": "elective",
                "elective_group": "NAE",
                "sections_action": None,
                "elective_action": None,
            },
            {
                "id": 3,
                "semester": 2,
                "course_code": "INF 271",
                "course_name": "Databases",
                "credits": 3,
                "ects": 5,
                "grade": "F",
                "passed": False,
                "course_type": "mandatory",
                "elective_group": None,
                "sections_action": None,
                "elective_action": None,
            },
            {
                "id": 4,
                "semester": 5,
                "course_code": "INF 381",
                "course_name": "Project Management information system",
                "credits": 3,
                "ects": 5,
                "grade": "IP",
                "passed": False,
                "course_type": "mandatory",
                "elective_group": None,
                "sections_action": None,
                "elective_action": None,
            },
            {
                "id": 5,
                "semester": 6,
                "course_code": "MDE 172",
                "course_name": "Philosophy",
                "credits": 3,
                "ects": 5,
                "grade": None,
                "passed": False,
                "course_type": "mandatory",
                "elective_group": None,
                "sections_action": {
                    "endpoint": "/api/courses/sections/MDE%20172",
                    "params": {"course_code": "MDE 172"},
                },
                "elective_action": None,
            },
            {
                "id": 6,
                "semester": 6,
                "course_code": "INF 3XX",
                "course_name": "Elective 6",
                "credits": 3,
                "ects": 5,
                "grade": None,
                "passed": False,
                "course_type": "elective",
                "elective_group": "AE",
                "sections_action": None,
                "elective_action": {
                    "endpoint": "/api/courses/electives/INF%203XX",
                    "params": {"elective_code": "INF 3XX"},
                },
            },
            {
                "id": 7,
                "semester": 8,
                "course_code": "INF 420",
                "course_name": "Senior Project",
                "credits": 5,
                "ects": 10,
                "grade": None,
                "passed": False,
                "course_type": "mandatory",
                "elective_group": None,
                "sections_action": None,
                "elective_action": None,
            },
        ],
    }
