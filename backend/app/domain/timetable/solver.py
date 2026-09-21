"""Timetable construction.

Pick exactly one lecture (``N``) and one practice (``P``) section per course — and one lab
(``L``) section for the courses that offer one — such that no two chosen sections overlap and
none is full, then rank the results by how well they match the student's soft preferences.

A student may also declare a *hard* day-off (``Preferences.required_free_days``): any section
meeting on one of those weekdays is never a candidate, full stop. That is distinct from the
existing soft ``preferred_free_days``, which only ranks feasible timetables and never removes an
option.

Backtracking with early cut-off. The search space is small — roughly five courses with a handful
of sections each — so exhaustive search with pruning is enough and a solver library would be a
dependency we could not justify at the defence.

When nothing fits, the result names the **blocking pair**: the two section groups that cannot
coexist. "No timetable found" is not an answer a student can act on; "the only INF 451 lecture
overlaps the only MAT 271 practice" is.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import time
from itertools import combinations
from typing import Dict, FrozenSet, List, Optional, Tuple

from app.domain.models import Catalog, Preferences, Section, SectionKind, TimeSlot, Weekday
from app.domain.timetable.conflicts import first_overlap

#: Soft-preference weights. Product decision, owned by the Product Owner — not a tuning knob.
#: They only order feasible timetables; they can never make an infeasible one acceptable.
PREFERENCE_WEIGHTS: Dict[str, float] = {
    "earliest_start": 3.0,
    "latest_end": 2.0,
    "free_day": 4.0,
    "preferred_instructor": 1.5,
    "compactness": 1.0,
}


@dataclass(frozen=True)
class PreferenceScore:
    """One satisfied-or-not soft preference, with the weight it contributed."""

    signal: str
    satisfied: bool
    weight: float
    detail: str

    @property
    def contribution(self) -> float:
        return self.weight if self.satisfied else 0.0


@dataclass(frozen=True)
class ScoredTimetable:
    sections: Tuple[Section, ...]
    score: float
    scores: Tuple[PreferenceScore, ...] = ()

    @property
    def section_ids(self) -> Tuple[str, ...]:
        return tuple(s.id for s in self.sections)

    @property
    def satisfied(self) -> Tuple[str, ...]:
        return tuple(s.signal for s in self.scores if s.satisfied)

    @property
    def unsatisfied(self) -> Tuple[str, ...]:
        return tuple(s.signal for s in self.scores if not s.satisfied)


@dataclass(frozen=True)
class BlockingPair:
    """Two sections that cannot coexist, where each is the *only* option for its course."""

    first_section_id: str
    second_section_id: str
    first_course: str
    second_course: str
    explanation: str


@dataclass(frozen=True)
class TimetableSearchResult:
    timetables: Tuple[ScoredTimetable, ...] = ()
    blocking_pairs: Tuple[BlockingPair, ...] = ()
    unavailable_courses: Tuple[str, ...] = field(default_factory=tuple)
    combinations_examined: int = 0

    @property
    def found(self) -> bool:
        return bool(self.timetables)


def _minutes(value: time) -> int:
    return value.hour * 60 + value.minute


def _required_groups(
    course_codes: Sequence[str],
    catalog: Catalog,
    required_free_days: FrozenSet[Weekday] = frozenset(),
) -> Tuple[List[Tuple[str, SectionKind, Tuple[Section, ...]]], List[str]]:
    """One group per (course, section kind) that the student must choose from.

    A course with no practice or lab sections contributes only the groups it actually offers —
    some courses genuinely have none, and demanding one would make every timetable infeasible.

    ``required_free_days`` is applied here, before the "any open sections?" check: a section
    meeting on a hard day-off is removed from the candidate pool exactly like a full section, so a
    course left with nothing viable surfaces through ``unavailable_courses`` rather than being
    silently dropped or silently ignoring the day-off.
    """

    groups: List[Tuple[str, SectionKind, Tuple[Section, ...]]] = []
    unavailable: List[str] = []

    for code in course_codes:
        kinds_present = False
        course_unavailable = False
        for kind in (SectionKind.LECTURE, SectionKind.PRACTICE, SectionKind.LAB):
            offered = catalog.sections_for(code, kind)
            if not offered:
                continue
            kinds_present = True
            eligible = tuple(
                s
                for s in offered
                if not any(slot.weekday in required_free_days for slot in s.slots)
            )
            open_sections = tuple(s for s in eligible if not s.is_full)
            if not open_sections:
                course_unavailable = True
                break
            groups.append((code, kind, open_sections))
        if course_unavailable or not kinds_present:
            unavailable.append(code)
            groups = [g for g in groups if g[0] != code]

    # Fewest options first: the most constrained group prunes the search tree earliest.
    groups.sort(key=lambda g: len(g[2]))
    return groups, unavailable


def _find_blocking_pairs(
    groups: Sequence[Tuple[str, SectionKind, Tuple[Section, ...]]],
) -> Tuple[BlockingPair, ...]:
    """Groups where *every* option of one clashes with *every* option of the other.

    That is the smallest honest explanation of infeasibility. A pair that merely clashes sometimes
    is not the reason the search failed.
    """

    pairs: List[BlockingPair] = []
    for (code_a, kind_a, options_a), (code_b, kind_b, options_b) in combinations(groups, 2):
        if code_a == code_b:
            continue

        every_pair_clashes = True
        witness = None
        for first in options_a:
            for second in options_b:
                overlap = first_overlap(first, second)
                if overlap is None:
                    every_pair_clashes = False
                    break
                if witness is None:
                    witness = (first, second, overlap)
            if not every_pair_clashes:
                break

        if not every_pair_clashes or witness is None:
            continue

        first, second, (slot_a, slot_b) = witness
        pairs.append(
            BlockingPair(
                first_section_id=first.id,
                second_section_id=second.id,
                first_course=code_a,
                second_course=code_b,
                explanation=(
                    f"every {code_a} {kind_a.value} section overlaps every "
                    f"{code_b} {kind_b.value} section "
                    f"(e.g. {slot_a.weekday.value} {slot_a.start:%H:%M}-{slot_a.end:%H:%M} "
                    f"vs {slot_b.start:%H:%M}-{slot_b.end:%H:%M})"
                ),
            )
        )
    return tuple(pairs)


def build_timetables(
    course_codes: Sequence[str],
    catalog: Catalog,
    preferences: Optional[Preferences] = None,
    *,
    limit: int = 5,
    max_combinations: int = 200_000,
) -> TimetableSearchResult:
    """Build conflict-free timetables for ``course_codes``, best first.

    ``limit`` caps how many are returned; ``max_combinations`` caps the search itself so a
    pathological catalog cannot hang a request. Hitting either cap still returns valid timetables —
    just not provably the best ones.
    """

    preferences = preferences or Preferences()
    groups, unavailable = _required_groups(
        course_codes, catalog, frozenset(preferences.required_free_days)
    )

    if not groups:
        return TimetableSearchResult(unavailable_courses=tuple(unavailable))

    solutions: List[Tuple[Section, ...]] = []
    examined = 0

    def backtrack(index: int, chosen: List[Section]) -> None:
        nonlocal examined
        if examined >= max_combinations:
            return
        if index == len(groups):
            examined += 1
            solutions.append(tuple(chosen))
            return
        _, _, options = groups[index]
        for option in options:
            if examined >= max_combinations:
                return
            # Early cut-off: reject as soon as the partial selection clashes.
            if any(first_overlap(option, picked) is not None for picked in chosen):
                examined += 1
                continue
            chosen.append(option)
            backtrack(index + 1, chosen)
            chosen.pop()

    backtrack(0, [])

    if not solutions:
        return TimetableSearchResult(
            blocking_pairs=_find_blocking_pairs(groups),
            unavailable_courses=tuple(unavailable),
            combinations_examined=examined,
        )

    scored = [score_timetable(sections, preferences) for sections in solutions]
    # Stable order: score first, then section ids, so the same input always yields the same output.
    scored.sort(key=lambda t: (-t.score, t.section_ids))
    return TimetableSearchResult(
        timetables=tuple(scored[:limit]),
        unavailable_courses=tuple(unavailable),
        combinations_examined=examined,
    )


def score_timetable(
    sections: Sequence[Section],
    preferences: Optional[Preferences] = None,
) -> ScoredTimetable:
    """Score a feasible timetable against soft preferences, keeping the per-signal breakdown.

    The breakdown is what the UI renders as "why this one ranked first" — the same structure that
    decided the order, so the explanation cannot drift from it.
    """

    preferences = preferences or Preferences()
    sections = tuple(sections)
    slots = [slot for section in sections for slot in section.slots]
    scores: List[PreferenceScore] = []

    if preferences.earliest_start is not None:
        limit = preferences.earliest_start
        offenders = [s for s in slots if s.start < limit]
        scores.append(
            PreferenceScore(
                signal="earliest_start",
                satisfied=not offenders,
                weight=PREFERENCE_WEIGHTS["earliest_start"],
                detail=(
                    f"nothing starts before {limit:%H:%M}"
                    if not offenders
                    else f"{len(offenders)} class(es) start before {limit:%H:%M}"
                ),
            )
        )

    if preferences.latest_end is not None:
        limit = preferences.latest_end
        offenders = [s for s in slots if s.end > limit]
        scores.append(
            PreferenceScore(
                signal="latest_end",
                satisfied=not offenders,
                weight=PREFERENCE_WEIGHTS["latest_end"],
                detail=(
                    f"nothing ends after {limit:%H:%M}"
                    if not offenders
                    else f"{len(offenders)} class(es) end after {limit:%H:%M}"
                ),
            )
        )

    for day in preferences.preferred_free_days:
        busy = [s for s in slots if s.weekday == day]
        scores.append(
            PreferenceScore(
                signal=f"free_{day.value}",
                satisfied=not busy,
                weight=PREFERENCE_WEIGHTS["free_day"],
                detail=(
                    f"{day.value} is free" if not busy else f"{len(busy)} class(es) on {day.value}"
                ),
            )
        )

    if preferences.preferred_instructors:
        wanted = set(preferences.preferred_instructors)
        matched = [s for s in sections if s.instructor in wanted]
        scores.append(
            PreferenceScore(
                signal="preferred_instructor",
                satisfied=bool(matched),
                weight=PREFERENCE_WEIGHTS["preferred_instructor"],
                detail=(
                    f"{len(matched)} section(s) with a preferred instructor"
                    if matched
                    else "no section with a preferred instructor"
                ),
            )
        )

    gap = _total_gap_minutes(slots)
    scores.append(
        PreferenceScore(
            signal="compactness",
            # A day with no dead time between classes. Fewer trips, fewer hours on campus.
            satisfied=gap == 0,
            weight=PREFERENCE_WEIGHTS["compactness"],
            detail=f"{gap} minute(s) of gaps between classes",
        )
    )

    score = sum(s.contribution for s in scores)
    return ScoredTimetable(sections=sections, score=score, scores=tuple(scores))


def _total_gap_minutes(slots: Sequence[TimeSlot]) -> int:
    """Idle minutes between consecutive classes, summed over the week."""

    total = 0
    by_day: Dict[Weekday, List[TimeSlot]] = {}
    for slot in slots:
        by_day.setdefault(slot.weekday, []).append(slot)
    for day_slots in by_day.values():
        ordered = sorted(day_slots, key=lambda s: s.start)
        for previous, following in zip(ordered, ordered[1:]):
            total += max(0, _minutes(following.start) - _minutes(previous.end))
    return total
