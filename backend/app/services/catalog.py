"""Catalog use cases.

The application layer: it loads data through a repository and hands domain objects to the domain
engines. No academic rules live here — those are in ``app.domain``.
"""

from __future__ import annotations

from typing import List, Optional, Tuple

from app.core.errors import NotFoundError
from app.domain.models import Catalog, Course, Section, SectionKind, Student
from app.repositories.fixtures import FixtureRepository


class CatalogService:
    def __init__(self, repository: Optional[FixtureRepository] = None) -> None:
        self._repository = repository or FixtureRepository()

    def catalog(self) -> Catalog:
        return self._repository.catalog()

    def student(self, student_id: Optional[str] = None) -> Student:
        if student_id is None:
            return self._repository.default_student()
        return self._repository.student(student_id)

    def list_courses(
        self,
        *,
        department: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Course], int]:
        courses = list(self.catalog().courses.values())

        if department:
            courses = [c for c in courses if c.department == department]
        if search:
            needle = search.casefold()
            courses = [
                c for c in courses if needle in c.code.casefold() or needle in c.title.casefold()
            ]

        courses.sort(key=lambda c: c.code)
        return courses[offset : offset + limit], len(courses)

    def get_course(self, code: str) -> Course:
        course = self.catalog().course(code)
        if course is None:
            raise NotFoundError(f"course {code} is not in this semester's catalog")
        return course

    def sections_for(self, code: str, kind: Optional[SectionKind] = None) -> Tuple[Section, ...]:
        self.get_course(code)  # 404 for an unknown course rather than an empty list
        return self.catalog().sections_for(code, kind)

    def get_sections(self, section_ids: List[str]) -> Tuple[Section, ...]:
        catalog = self.catalog()
        found = []
        for section_id in section_ids:
            section = catalog.sections.get(section_id)
            if section is None:
                raise NotFoundError(f"section {section_id} does not exist")
            found.append(section)
        return tuple(found)
