"""Timetable conflict detection.

Two sections conflict when any of their time slots overlap. ``end`` is exclusive, so 10:00–11:00
and 11:00–12:00 are back-to-back, not a clash — the boundary case this module exists to get right.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from itertools import combinations
from typing import List, Optional, Tuple

from app.domain.models import Section, TimeSlot


@dataclass(frozen=True)
class Conflict:
    """One overlapping pair, with the slots that overlap so the UI can point at them."""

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
    """The first overlapping slot pair, or ``None``. Used for early cut-off in the solver."""

    for slot_a in a.slots:
        for slot_b in b.slots:
            if slot_a.overlaps(slot_b):
                return (slot_a, slot_b)
    return None


def sections_conflict(a: Section, b: Section) -> bool:
    return first_overlap(a, b) is not None


def find_conflicts(sections: Sequence[Section]) -> Tuple[Conflict, ...]:
    """Every conflicting pair in a selection.

    Returns all of them, not just the first: a student who picked four clashing sections wants to
    see all four problems, not to fix one and be told about the next.
    """

    conflicts: List[Conflict] = []
    for a, b in combinations(sections, 2):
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
