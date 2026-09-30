"""Timetable conflict detection.

``end`` is exclusive: 10:00-11:00 and 11:00-12:00 are back to back, not a clash.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from itertools import combinations
from typing import List, Optional, Tuple

from app.domain.models import Section, TimeSlot


@dataclass(frozen=True)
class Conflict:
    """One overlapping pair, with the slots that overlap."""

    first_section_id: str
    second_section_id: str
    first_slot: TimeSlot
    second_slot: TimeSlot

    @property
    def section_ids(self) -> Tuple[str, str]:
        return (self.first_section_id, self.second_section_id)

    def describe(self) -> str:
        return (
            f"{self.first_section_id} ({self.first_slot.weekday.value} "
            f"{self.first_slot.start:%H:%M}–{self.first_slot.end:%H:%M}) overlaps "
            f"{self.second_section_id} ({self.second_slot.weekday.value} "
            f"{self.second_slot.start:%H:%M}–{self.second_slot.end:%H:%M})"
        )


def first_overlap(a: Section, b: Section) -> Optional[Tuple[TimeSlot, TimeSlot]]:
    """The first overlapping slot pair, or ``None``. Used for the solver's early cut-off."""

    for slot_a in a.slots:
        for slot_b in b.slots:
            if slot_a.overlaps(slot_b):
                return (slot_a, slot_b)
    return None


def sections_conflict(a: Section, b: Section) -> bool:
    return first_overlap(a, b) is not None


def find_conflicts(sections: Sequence[Section]) -> Tuple[Conflict, ...]:
    """Every conflicting pair in a selection, not just the first.

    A section listed twice is one section: it never conflicts with itself.
    """

    unique = list({section.id: section for section in sections}.values())
    conflicts: List[Conflict] = []
    for a, b in combinations(unique, 2):
        overlap = first_overlap(a, b)
        if overlap is not None:
            first, second = overlap
            conflicts.append(
                Conflict(
                    first_section_id=a.id,
                    second_section_id=b.id,
                    first_slot=first,
                    second_slot=second,
                )
            )
    return tuple(conflicts)


def has_conflict(sections: Iterable[Section]) -> bool:
    return bool(find_conflicts(tuple(sections)))
