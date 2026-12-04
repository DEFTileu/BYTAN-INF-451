"""The course catalog page: which courses the semester being planned offers, and which of them match the filters.

Pure: curriculum data in, courses out. No database, no SDU call, no clock.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Literal, get_args

from bytan.domain.plan import slot_keys
from bytan.domain.term import default_semester, is_open_row, normalize_slot_rows
from bytan.schemas import CatalogFilters, CatalogNotice, Course, CurriculumRow, ElectiveOption, Weekday

CourseKind = Literal["mandatory", "elective"]
Options = dict[tuple[int, str], list[ElectiveOption] | None]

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
    elective_group: str | None = None


def _open_slots(rows: list[CurriculumRow], term: int) -> Iterator[tuple[tuple[int, str], CurriculumRow]]:
    """The open elective slots whose options belong in the catalog, by options key: those of the planned semester,
    and those of any other semester the source offers Choose on."""
    for semester in sorted({r.semester for r in rows if r.is_slot}):
        open_slots = [r for r in rows if r.semester == semester and r.is_slot and is_open_row(r)]
        for key, slot in slot_keys(open_slots).items():
            if slot.choosable or semester == term:
                yield (semester, key), slot


def offered_courses(rows: list[CurriculumRow], courses: dict[str, Course], elective_options: Options) -> list[Course]:
    """The courses of the semester the planner plans (`default_semester`), by code, whether or not registration is
    open: its open and registered study-plan rows and the available options of its open slots. Next to them,
    whatever else the source lets the student take now: a row or slot of another semester it offers Choose on, and
    any course it lists sections for. Never a course the student has passed or is taking in another semester.
    Sections come back lecture, practice, lab, each by number; their slots Monday to Saturday."""
    rows = normalize_slot_rows(rows, courses)
    term = default_semester(rows)
    codes = {code for code, course in courses.items() if course.sections}
    for r in rows:
        if r.is_slot:
            continue
        if r.semester == term and (r.in_progress or is_open_row(r)) or r.choosable and is_open_row(r):
            codes.add(r.code)
    for key, _ in _open_slots(rows, term):
        codes |= {o.code for o in elective_options.get(key) or [] if o.available}
    codes -= {r.code for r in rows if not r.is_slot and (r.passed or r.in_progress and r.semester != term)}
    return [_ordered(courses[code]) for code in sorted(codes & courses.keys())]


def catalog_notices(rows: list[CurriculumRow], courses: dict[str, Course], elective_options: Options,
                    offered: list[Course], sections_unavailable: frozenset[str] = frozenset()) -> list[CatalogNotice]:
    """What the list cannot show. Options that are None are missing: not listed yet when the source offers no Choose
    on the slot, failed to load when it does. `sections_unavailable` are the courses whose sections failed to load."""
    rows = normalize_slot_rows(rows, courses)
    found: set[CatalogNotice] = set()
    for key, slot in _open_slots(rows, default_semester(rows)):
        if elective_options.get(key) is None:
            found.add("electives_unavailable" if slot.choosable else "electives_not_listed")
    if sections_unavailable & {c.code for c in offered}:
        found.add("sections_unavailable")
    return [notice for notice in get_args(CatalogNotice) if notice in found]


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
    if query.elective_group is not None and (course.elective_group or "").casefold() != query.elective_group.strip().casefold():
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
        elective_groups=sorted({c.elective_group for c in courses if c.elective_group}),
    )
