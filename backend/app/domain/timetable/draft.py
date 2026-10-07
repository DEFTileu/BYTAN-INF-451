"""Pure selection checks for a manually edited plan."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass

from app.domain.models import Catalog, Preferences, Section, SectionKind
from app.domain.timetable.conflicts import Conflict, find_conflicts


@dataclass(frozen=True)
class DraftSelectionCheck:
    conflicts: tuple[Conflict, ...]
    missing_schedule_section_ids: tuple[str, ...]
    missing_kinds: tuple[tuple[str, str], ...]
    duplicate_kinds: tuple[tuple[str, str], ...]
    full_section_ids: tuple[str, ...]
    unknown_capacity_section_ids: tuple[str, ...]
    required_free_day_section_ids: tuple[str, ...]
    unavailable_courses: tuple[str, ...]


def check_draft_selection(
    course_codes: list[str], sections: list[Section], catalog: Catalog, preferences: Preferences
) -> DraftSelectionCheck:
    counts = Counter((section.course_code, section.kind) for section in sections)
    missing = []
    unavailable = []
    for code in course_codes:
        offered = catalog.sections_for(code)
        if not offered:
            unavailable.append(code)
        for kind in SectionKind:
            if any(section.kind == kind for section in offered) and not counts[(code, kind)]:
                missing.append((code, kind.value))
    return DraftSelectionCheck(
        conflicts=find_conflicts(sections),
        missing_schedule_section_ids=tuple(section.id for section in sections if not section.slots),
        missing_kinds=tuple(missing),
        duplicate_kinds=tuple(
            (code, kind.value) for (code, kind), count in counts.items() if count > 1
        ),
        full_section_ids=tuple(
            section.id for section in sections if section.capacity > 0 and section.is_full
        ),
        unknown_capacity_section_ids=tuple(
            section.id for section in sections if section.capacity <= 0
        ),
        required_free_day_section_ids=tuple(
            section.id
            for section in sections
            if any(slot.weekday in preferences.required_free_days for slot in section.slots)
        ),
        unavailable_courses=tuple(unavailable),
    )
