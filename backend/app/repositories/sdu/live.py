"""The student's own portal data, read live, behind the ``DataRepository`` protocol."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional

from app.core.errors import DataUnavailableError, NotFoundError
from app.domain.eligibility.graph import validate_prerequisite_graph
from app.domain.models import Catalog, Section, Student
from app.repositories.sdu.portal.curriculum import CurriculumRow
from app.repositories.sdu.portal.reader import PortalReader
from app.repositories.sdu.portal.requisites import build_prerequisite_rules
from app.repositories.sdu.sections import merge_sections
from app.repositories.sdu.transcript import (
    build_student,
    normalize_course_code,
    parse_courses,
)

LIVE_STUDENT_ID = "student-sdu-live"
PROGRAM_PLACEHOLDER = "SDU"


@dataclass(frozen=True)
class _Loaded:
    catalog: Catalog
    student: Student


def _year(rows: List[CurriculumRow]) -> int:
    graded = [row.semester for row in rows if row.grade]
    return (max(graded) + 1) // 2 if graded else 1


class SduLiveRepository:
    """Loads once, on first use, and answers every later call from that load."""

    def __init__(self, reader: PortalReader) -> None:
        self._reader = reader
        self._loaded: Optional[_Loaded] = None

    def catalog(self) -> Catalog:
        return self._load().catalog

    def student(self, student_id: str) -> Student:
        student = self._load().student
        if student_id != student.id:
            raise NotFoundError(f"no student {student_id} in the SDU portal data")
        return student

    def default_student(self) -> Student:
        return self._load().student

    def _load(self) -> _Loaded:
        if self._loaded is None:
            self._loaded = self._read()
        return self._loaded

    def _read(self) -> _Loaded:
        rows = [row for row in self._reader.curriculum() if row.credits is not None]
        if not rows:
            raise DataUnavailableError("no SDU curriculum row carried a credit value")
        transcript_rows = [row.as_transcript_row() for row in rows]
        courses = parse_courses(transcript_rows)
        student = build_student(
            transcript_rows,
            student_id=LIVE_STUDENT_ID,
            program=PROGRAM_PLACEHOLDER,
            year=_year(rows),
            credit_limit=None,
        )
        by_code = {course.code: course for course in courses}

        portal_codes = {normalize_course_code(row.portal_code): row.portal_code for row in rows}
        batches = [
            self._reader.sections(portal_codes[code])
            for code in student.study_plan
            if code in by_code
        ]
        try:
            sections: Dict[str, Section] = {
                section.id: section
                for section in merge_sections(batches)
                if section.course_code in by_code
            }
        except ValueError as error:
            raise DataUnavailableError("the SDU portal returned conflicting sections") from error

        requisites = {normalize_course_code(row.portal_code): row.requisites for row in rows}
        rules = build_prerequisite_rules(
            {code: text for code, text in requisites.items() if code in by_code}, by_code
        )
        try:
            prerequisites = validate_prerequisite_graph(by_code, rules.values())
        except ValueError as error:
            raise DataUnavailableError("the SDU prerequisites contain a cycle") from error
        catalog = Catalog(courses=by_code, sections=sections, prerequisites=prerequisites)
        return _Loaded(catalog=catalog, student=student)
