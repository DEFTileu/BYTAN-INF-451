"""The course catalog page: which courses are offered now, and which of them match the student's filters.

Pure: curriculum data in, courses out. No database, no SDU call, no clock.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, get_args

from bytan.domain.plan import slot_keys
from bytan.domain.term import is_open_row
from bytan.schemas import CatalogFilters, Course, CurriculumRow, ElectiveOption, Weekday

CourseKind = Literal["mandatory", "elective"]

_DAY_ORDER = {day: i for i, day in enumerate(get_args(Weekday))}
_SECTION_ORDER = {"lecture": 0, "practice": 1, "lab": 2}
_KIND_ORDER = {"mandatory": 0, "elective": 1}


@dataclass(frozen=True)
class CourseQuery:
    """Every filter is optional; the ones that are set must all hold."""

    text: str = ""
    credits: int | None = None
    weekday: Weekday | None = None
    kind: CourseKind | None = None
    department: str | None = None


def offered_courses(rows: list[CurriculumRow], courses: dict[str, Course],
                    elective_options: dict[tuple[int, str], list[ElectiveOption] | None]) -> list[Course]:
    """The courses a student can register for now, by code. A course is offered when the data source lists a
    section for it, offers Choose on its study-plan row, or lists it as an available option of an open slot it
    offers Choose on. Sections come back lecture, practice, lab, each by number; their slots Monday to Saturday."""
    codes = {code for code, course in courses.items() if course.sections}
    codes |= {r.code for r in rows if not r.is_slot and r.choosable and is_open_row(r)}
    for semester in {r.semester for r in rows if r.is_slot}:
        open_slots = [r for r in rows if r.semester == semester and r.is_slot and is_open_row(r)]
        for key, slot in slot_keys(open_slots).items():
            if slot.choosable:
                codes |= {o.code for o in elective_options.get((semester, key)) or [] if o.available}
    return [_ordered(courses[code]) for code in sorted(codes & courses.keys())]


def _ordered(course: Course) -> Course:
    sections = [s.model_copy(update={"slots": sorted(s.slots, key=lambda slot: (_DAY_ORDER[slot.weekday], slot.start))})
                for s in sorted(course.sections, key=lambda s: (_SECTION_ORDER[s.kind], s.number, s.id))]
    return course.model_copy(update={"sections": sections})


def matches(course: Course, query: CourseQuery) -> bool:
    text = query.text.strip().casefold()
    if text and text not in course.code.casefold() and text not in course.title.casefold():
        return False
    if query.credits is not None and course.credits != query.credits:
        return False
    if query.kind is not None and course.kind != query.kind:
        return False
    if query.department is not None and course.department.casefold() != query.department.strip().casefold():
        return False
    # A course meets on a weekday when any of its sections does: a section the student could pick is there.
    if query.weekday is not None and not any(slot.weekday == query.weekday
                                             for section in course.sections for slot in section.slots):
        return False
    return True


def filter_courses(courses: list[Course], query: CourseQuery) -> list[Course]:
    return [c for c in courses if matches(c, query)]


def filter_options(courses: list[Course]) -> CatalogFilters:
    """The values the courses really have, so the page offers no filter that can only come back empty."""
    days = {slot.weekday for c in courses for section in c.sections for slot in section.slots}
    return CatalogFilters(
        credits=sorted({c.credits for c in courses}),
        weekdays=sorted(days, key=_DAY_ORDER.__getitem__),
        kinds=sorted({c.kind for c in courses}, key=_KIND_ORDER.__getitem__),
        departments=sorted({c.department for c in courses if c.department}),
    )
