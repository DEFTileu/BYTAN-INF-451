"""Loads the committed synthetic dataset into domain objects.

This is the offline data source — `BYTAN_DATA_SOURCE=fixture`, the default. It is what makes the
demo runnable after the SDU registration window closes, and what the domain tests read.

Parsing lives here, not in the domain: the engines take domain objects and never know where they
came from.
"""

from __future__ import annotations

import json
from datetime import time
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.domain.models import (
    Catalog,
    CompletedCourse,
    Course,
    CourseKind,
    PrerequisiteRule,
    Section,
    SectionKind,
    Student,
    TimeSlot,
    Weekday,
)


def _parse_time(value: str) -> time:
    hours, minutes = value.split(":")
    return time(int(hours), int(minutes))


def _load(directory: Path, name: str) -> List[Dict[str, Any]]:
    path = directory / f"{name}.json"
    if not path.exists():
        raise NotFoundError(f"fixture file missing: {path}")
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def _build_catalog(directory: Path) -> Catalog:
    courses = {
        row["code"]: Course(
            code=row["code"],
            title=row["title"],
            credits=int(row["credits"]),
            kind=CourseKind(row.get("kind", "elective")),
            department=row.get("department"),
        )
        for row in _load(directory, "courses")
    }

    sections: Dict[str, Section] = {}
    for row in _load(directory, "sections"):
        slots: Tuple[TimeSlot, ...] = tuple(
            TimeSlot(
                weekday=Weekday(slot["weekday"]),
                start=_parse_time(slot["start"]),
                end=_parse_time(slot["end"]),
                room=slot.get("room"),
            )
            for slot in row.get("slots", [])
        )
        sections[row["id"]] = Section(
            id=row["id"],
            course_code=row["course_code"],
            kind=SectionKind(row["kind"]),
            number=row["number"],
            slots=slots,
            instructor=row.get("instructor"),
            capacity=int(row.get("capacity", 0)),
            enrolled=int(row.get("enrolled", 0)),
        )

    prerequisites = {
        row["course_code"]: PrerequisiteRule(
            course_code=row["course_code"],
            requires=tuple(row.get("requires", ())),
            corequires=tuple(row.get("corequires", ())),
        )
        for row in _load(directory, "prerequisites")
    }

    return Catalog(courses=courses, sections=sections, prerequisites=prerequisites)


def _build_students(directory: Path) -> Dict[str, Student]:
    students: Dict[str, Student] = {}
    for row in _load(directory, "students"):
        students[row["id"]] = Student(
            id=row["id"],
            program=row["program"],
            year=int(row["year"]),
            credit_limit=int(row["credit_limit"]),
            completed=tuple(
                CompletedCourse(
                    code=item["code"],
                    grade=item.get("grade"),
                    passed=bool(item.get("passed", True)),
                )
                for item in row.get("completed", [])
            ),
            study_plan=tuple(row.get("study_plan", ())),
            interests=tuple(row.get("interests", ())),
        )
    return students


class FixtureRepository:
    """Read-only access to the synthetic dataset.

    Cached per directory: the fixture does not change while the process runs, and re-reading it on
    every request would show up immediately in the timetable endpoints.
    """

    def __init__(self, directory: Optional[Path] = None) -> None:
        self.directory = Path(directory) if directory else get_settings().fixtures_dir

    @lru_cache(maxsize=4)  # noqa: B019 - bounded, and instances are per-directory
    def _cached_catalog(self) -> Catalog:
        return _build_catalog(self.directory)

    @lru_cache(maxsize=4)  # noqa: B019
    def _cached_students(self) -> Dict[str, Student]:
        return _build_students(self.directory)

    def catalog(self) -> Catalog:
        return self._cached_catalog()

    def student(self, student_id: str) -> Student:
        students = self._cached_students()
        if student_id not in students:
            raise NotFoundError(f"no student {student_id} in the fixture dataset")
        return students[student_id]

    def default_student(self) -> Student:
        students = self._cached_students()
        if not students:
            raise NotFoundError("the fixture dataset contains no students")
        return next(iter(students.values()))
