"""Which candidate sections lack the data a timetable search needs.

A section with no meeting times cannot be placed, and a reported capacity of zero cannot be told
apart from "capacity unknown". Searching over such sections would present missing data as proven
unavailability, so every caller checks first and reports the gap instead.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from app.domain.models import Catalog, Section


@dataclass(frozen=True)
class IncompleteSections:
    missing_schedule_section_ids: tuple[str, ...] = ()
    unknown_capacity_section_ids: tuple[str, ...] = ()

    def __bool__(self) -> bool:
        return bool(self.missing_schedule_section_ids or self.unknown_capacity_section_ids)


def find_incomplete_sections(course_codes: Iterable[str], catalog: Catalog) -> IncompleteSections:
    sections: list[Section] = []
    for code in dict.fromkeys(course_codes):
        sections.extend(catalog.sections_for(code))
    return IncompleteSections(
        missing_schedule_section_ids=tuple(s.id for s in sections if not s.slots),
        unknown_capacity_section_ids=tuple(s.id for s in sections if s.capacity <= 0),
    )
