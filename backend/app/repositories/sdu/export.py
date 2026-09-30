"""Serializes normalized ``Course``/``Student`` data into the fixture JSON shape.

Kept separate from ``transcript.py`` so parsing (raw SDU shape -> domain dataclasses) and
serialization (domain dataclasses -> the ``fixtures/synthetic/*.json`` file shape) stay two
testable steps. Consumed by ``app/scripts/export_sdu_transcript.py``.

Writes to a *directory*, never into ``fixtures/synthetic/`` directly — promoting an export to
the committed synthetic fixture is a deliberate, manual step a human takes after reviewing the
anonymized output (``fixtures/README.md``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable, List

from app.domain.models import CompletedCourse, Course, Section, Student


def course_to_json(course: Course) -> dict:
    row: dict = {
        "code": course.code,
        "title": course.title,
        "credits": course.credits,
        "kind": course.kind.value,
    }
    if course.department:
        row["department"] = course.department
    return row


def completed_to_json(item: CompletedCourse) -> dict:
    return {"code": item.code, "grade": item.grade, "passed": item.passed}


def student_to_json(student: Student) -> dict:
    return {
        "id": student.id,
        "program": student.program,
        "year": student.year,
        "credit_limit": student.credit_limit,
        "interests": list(student.interests),
        "study_plan": list(student.study_plan),
        "completed": [completed_to_json(item) for item in student.completed],
    }


def section_to_json(section: Section) -> dict:
    slots = []
    for slot in section.slots:
        slot_row: dict = {
            "weekday": slot.weekday.value,
            "start": slot.start.strftime("%H:%M"),
            "end": slot.end.strftime("%H:%M"),
        }
        if slot.room:
            slot_row["room"] = slot.room
        slots.append(slot_row)
    row: dict = {
        "id": section.id,
        "course_code": section.course_code,
        "kind": section.kind.value,
        "number": section.number,
        "capacity": section.capacity,
        "enrolled": section.enrolled,
        "slots": slots,
    }
    if section.instructor:
        row["instructor"] = section.instructor
    return row


def write_courses(courses: Iterable[Course], output_dir: Path) -> Path:
    path = output_dir / "courses.json"
    payload: List[dict] = [course_to_json(c) for c in courses]
    path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def write_students(students: Iterable[Student], output_dir: Path) -> Path:
    path = output_dir / "students.json"
    payload: List[dict] = [student_to_json(s) for s in students]
    path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def write_sections(sections: Iterable[Section], output_dir: Path) -> Path:
    path = output_dir / "sections.json"
    payload: List[dict] = [section_to_json(s) for s in sections]
    path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path
