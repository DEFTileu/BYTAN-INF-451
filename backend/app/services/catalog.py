"""Catalog use cases. Loads data and hands it to the domain; no academic rules here."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, time
from typing import Dict, Iterable, List, Optional, Tuple

from app.core.errors import NotFoundError
from app.domain.models import (
    KIND_ORDER,
    Catalog,
    Course,
    Section,
    SectionKind,
    Student,
    TimeSlot,
    Weekday,
)
from app.repositories.fixtures import FixtureRepository
from app.repositories.protocols import DataRepository
from app.repositories.sdu_platform.repository import SduPlatformRepository
from app.services.selection_catalog import read_selection_catalog


class CatalogService:
    def __init__(self, repository: Optional[DataRepository] = None) -> None:
        self._repository = repository or FixtureRepository()

    @property
    def section_combinations_verified(self) -> bool:
        return not isinstance(self._repository, SduPlatformRepository)

    def catalog(self) -> Catalog:
        return self._repository.catalog()

    def profile_catalog(self) -> Catalog:
        return self._repository.profile_catalog()

    def catalog_for(self, codes: Iterable[str]) -> Catalog:
        """A catalog carrying sections only for ``codes``.

        The live repository fetches one upstream sections request per code, so an unrelated
        course can neither slow nor fail the call. Other repositories already hold everything.
        """

        if not isinstance(self._repository, SduPlatformRepository):
            return self.catalog()
        return read_selection_catalog(self._repository, sorted(set(codes))).catalog

    def _courses_index(self) -> Catalog:
        if isinstance(self._repository, SduPlatformRepository):
            return self.profile_catalog()
        return self.catalog()

    def student(self, student_id: Optional[str] = None) -> Student:
        if student_id is None:
            return self._repository.default_student()
        return self._repository.student(student_id)

    def list_courses(
        self,
        *,
        department: Optional[str] = None,
        search: Optional[str] = None,
        credits: Optional[int] = None,
        weekday: Optional[Weekday] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Course], int]:
        courses = list(self._courses_index().courses.values())

        if department:
            courses = [c for c in courses if c.department == department]
        if search:
            needle = search.casefold()
            courses = [
                c for c in courses if needle in c.code.casefold() or needle in c.title.casefold()
            ]
        if credits is not None:
            courses = [c for c in courses if c.credits == credits]
        courses.sort(key=lambda c: c.code)
        if weekday:
            # Weekdays live only on sections, so this filter must load sections for every
            # course that survived the cheaper filters above; pagination follows it so the
            # total stays exact. Without it, only the returned page is hydrated.
            catalog = self.catalog_for(c.code for c in courses)
            course_codes = {
                s.course_code
                for s in catalog.sections.values()
                if any(slot.weekday == weekday for slot in s.slots)
            }
            courses = [c for c in courses if c.code in course_codes]
        return courses[offset : offset + limit], len(courses)

    def get_course(self, code: str) -> Course:
        course = self._courses_index().course(code)
        if course is None:
            raise NotFoundError(f"course {code} is not in this semester's catalog")
        return course

    def sections_for(self, code: str, kind: Optional[SectionKind] = None) -> Tuple[Section, ...]:
        self.get_course(code)  # 404 for an unknown course rather than an empty list
        return self.catalog_for([code]).sections_for(code, kind)

    def sections_by_course(self, codes: Iterable[str]) -> Dict[str, Tuple[Section, ...]]:
        """Sections of several courses in one pass, for the catalog list page.

        Every requested code gets an entry; a course with no sections maps to ``()``
        rather than being dropped, so the caller can still list it. Sections run in the
        order a course is taken — lecture ("N"), practice ("P"), lab ("L") — then by
        section number and id; within a section the slots run Monday to Saturday, then by
        start time.
        """
        wanted: Dict[str, List[Section]] = {code: [] for code in codes}
        for section in self.catalog_for(wanted).sections.values():
            bucket = wanted.get(section.course_code)
            if bucket is not None:
                bucket.append(section)
        return {
            code: tuple(_with_ordered_slots(s) for s in sorted(found, key=_section_order))
            for code, found in wanted.items()
        }

    def seats_fetched_at(self) -> Dict[str, datetime]:
        """Seat-snapshot time per course code; empty when the source keeps no snapshots."""

        read = getattr(self._repository, "section_fetched_at", None)
        return read() if read is not None else {}

    def refresh_sections(
        self, code: str, kind: Optional[SectionKind] = None
    ) -> Tuple[Tuple[Section, ...], Optional[datetime]]:
        """Re-fetch one course's sections from the source, bypassing the seat cache."""

        course = self.get_course(code)
        if not isinstance(self._repository, SduPlatformRepository):
            return self.sections_for(code, kind), None
        sections, fetched_at = self._repository.section_snapshot(course.code, refresh=True)
        ordered = sorted(
            (s for s in sections if kind is None or s.kind == kind), key=_section_order
        )
        return tuple(_with_ordered_slots(s) for s in ordered), fetched_at

    def get_sections(self, section_ids: List[str]) -> Tuple[Section, ...]:
        catalog = self.catalog()
        found = []
        for section_id in section_ids:
            section = catalog.sections.get(section_id)
            if section is None:
                raise NotFoundError(f"section {section_id} does not exist")
            found.append(section)
        return tuple(found)


def _section_order(section: Section) -> Tuple[int, str, str]:
    return (KIND_ORDER[section.kind], section.number, section.id)


_WEEKDAY_ORDER = {day: index for index, day in enumerate(Weekday)}


def _slot_order(slot: TimeSlot) -> Tuple[int, time]:
    return (_WEEKDAY_ORDER[slot.weekday], slot.start)


def _with_ordered_slots(section: Section) -> Section:
    return replace(section, slots=tuple(sorted(section.slots, key=_slot_order)))
