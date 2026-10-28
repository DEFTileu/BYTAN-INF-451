"""Replacement sections for a selection that has timetable conflicts."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import FrozenSet, List, Tuple

from app.domain.models import Catalog, Section, SectionKind, Weekday
from app.domain.timetable.conflicts import Conflict, find_conflicts


@dataclass(frozen=True)
class SectionAlternatives:
    """Sections that could replace one conflicting selected section.

    An empty ``alternatives`` is an answer, not missing data: no section of the same course and
    kind fits the rest of the selection.
    """

    section_id: str
    course_code: str
    kind: SectionKind
    alternatives: Tuple[Section, ...]


def suggest_alternative_sections(
    selection: Sequence[Section],
    catalog: Catalog,
    *,
    required_free_days: FrozenSet[Weekday] = frozenset(),
) -> Tuple[SectionAlternatives, ...]:
    """For every section involved in a conflict, the sections that would remove its conflicts.

    A replacement teaches the same course and section kind, has meeting times, reports a free
    seat, avoids every required free day, and overlaps no other selected section. Swapping only
    that one section must leave it conflict-free, so a section that clashes with two others gets
    alternatives that clear both clashes.
    """

    unique = list({section.id: section for section in selection}.values())
    selected_ids = {section.id for section in unique}
    alternatives: List[SectionAlternatives] = []
    for section in _conflicting_sections(unique, find_conflicts(unique)):
        others = [other for other in unique if other.id != section.id]
        fitting = tuple(
            candidate
            for candidate in catalog.sections_for(section.course_code, section.kind)
            if candidate.id not in selected_ids
            and candidate.slots
            and not candidate.is_full
            and not any(slot.weekday in required_free_days for slot in candidate.slots)
            and not any(candidate.overlaps(other) for other in others)
        )
        alternatives.append(
            SectionAlternatives(
                section_id=section.id,
                course_code=section.course_code,
                kind=section.kind,
                alternatives=fitting,
            )
        )
    return tuple(alternatives)


def _conflicting_sections(
    selection: Sequence[Section], conflicts: Sequence[Conflict]
) -> Tuple[Section, ...]:
    involved = {section_id for conflict in conflicts for section_id in conflict.section_ids}
    return tuple(section for section in selection if section.id in involved)
