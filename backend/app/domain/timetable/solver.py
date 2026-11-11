"""Timetable construction.

Pick exactly one lecture (``N``) and one practice (``P``) section per course — and one lab
(``L``) section for the courses that offer one — such that no two chosen sections overlap and
none is full, then rank the results by how well they match the student's soft preferences.

A student may also declare a *hard* day-off (``Preferences.required_free_days``): any section
meeting on one of those weekdays is never a candidate, full stop. That is distinct from the
existing soft ``preferred_free_days``, which only ranks feasible timetables and never removes an
option.

Backtracking with early cut-off: the space is roughly five courses times a handful of sections, so
a solver library would be unjustifiable.

When nothing fits the result names the blocking pair, because "no timetable found" is not
something a student can act on.
"""

from __future__ import annotations

from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import time
from itertools import combinations
from typing import Dict, FrozenSet, List, Optional, Tuple

from app.domain.models import Catalog, Preferences, Section, SectionKind, TimeSlot, Weekday
from app.domain.timetable.conflicts import first_overlap

#: Product decision, owned by the Product Owner. These only order feasible timetables.
PREFERENCE_WEIGHTS: Dict[str, float] = {
    "earliest_start": 3.0,
    "latest_end": 2.0,
    "free_day": 4.0,
    "preferred_instructor": 1.5,
    "compactness": 1.0,
}


@dataclass(frozen=True)
class PreferenceScore:
    """One soft preference and the weight it contributed."""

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
    """Two sections that cannot coexist, each the only option for its course."""

    first_section_id: str
    second_section_id: str
    first_course: str
    second_course: str
    explanation: str


@dataclass(frozen=True)
class BlockingCourseSet:
    """A smallest group of requested courses that cannot be scheduled together.

    Every smaller group of these courses can be. It is how a joint clash of three or more courses
    is named when no single pair always clashes.
    """

    courses: Tuple[str, ...]
    explanation: str


@dataclass(frozen=True)
class TimetableSearchResult:
    timetables: Tuple[ScoredTimetable, ...] = ()
    blocking_pairs: Tuple[BlockingPair, ...] = ()
    blocking_course_sets: Tuple[BlockingCourseSet, ...] = ()
    unavailable_courses: Tuple[str, ...] = field(default_factory=tuple)
    combinations_examined: int = 0
    search_complete: bool = True
    search_limit_reached: bool = False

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
    """One group per (course, section kind) to choose from.

    A course with no practice or lab sections contributes only the groups it actually offers —
    some courses genuinely have none, and demanding one would make every timetable infeasible.

    ``required_free_days`` is applied here, before the "any open sections?" check: a section
    meeting on a hard day-off is removed from the candidate pool exactly like a full section, so a
    course left with nothing viable surfaces through ``unavailable_courses`` rather than being
    silently dropped or silently ignoring the day-off.
    """

    groups: List[Tuple[str, SectionKind, Tuple[Section, ...]]] = []
    unavailable: List[str] = []

    for code in dict.fromkeys(course_codes):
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
                if s.slots and not any(slot.weekday in required_free_days for slot in s.slots)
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
    """Groups where every option of one clashes with every option of the other.

    A pair that only sometimes clashes is not why the search failed. Two groups of the same course
    (its only lecture against its only practice) count: that clash blocks the course on its own.
    """

    pairs: List[BlockingPair] = []
    for (code_a, kind_a, options_a), (code_b, kind_b, options_b) in combinations(groups, 2):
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

    ``max_combinations`` bounds attempted section extensions, including partial selections.
    An interrupted search returns valid results without claiming optimality or infeasibility.
    """

    if limit < 1 or max_combinations < 0:
        raise ValueError("limit must be positive and max_combinations must be nonnegative")
    preferences = preferences or Preferences()
    groups, unavailable = _required_groups(
        course_codes, catalog, frozenset(preferences.required_free_days)
    )

    if not groups:
        return TimetableSearchResult(unavailable_courses=tuple(unavailable))

    masks = _occupancy_masks(groups)
    if unavailable:
        # No partial timetable, but the remaining courses' own clashes are still worth naming.
        sets, _ = _find_blocking_course_sets(groups, masks, max_combinations, False)
        return TimetableSearchResult(
            blocking_pairs=_find_blocking_pairs(groups),
            blocking_course_sets=sets,
            unavailable_courses=tuple(unavailable),
        )
    penalties, weights = _preference_penalties(groups, preferences)
    theoretical_maximum = sum(weights) + PREFERENCE_WEIGHTS["compactness"]
    wanted = set(preferences.preferred_instructors)
    if wanted:
        theoretical_maximum += PREFERENCE_WEIGHTS["preferred_instructor"]
    instructor_possible = [False] * (len(groups) + 1)
    for index in range(len(groups) - 1, -1, -1):
        instructor_possible[index] = instructor_possible[index + 1] or any(
            section.instructor in wanted for section in groups[index][2]
        )
    minimum_ids = tuple(min(section.id for section in group[2]) for group in groups)
    best: List[ScoredTimetable] = []
    best_keys: List[Tuple[float, Tuple[str, ...]]] = []
    examined = 0
    search_limit_reached = False

    def backtrack(
        index: int, chosen: List[Section], occupied: int, penalty: int, matched: bool
    ) -> None:
        nonlocal examined, search_limit_reached
        if len(best) == limit:
            upper = theoretical_maximum - sum(
                weight for bit, weight in enumerate(weights) if penalty & (1 << bit)
            )
            if wanted and not matched and not instructor_possible[index]:
                upper -= PREFERENCE_WEIGHTS["preferred_instructor"]
            lower_key = (-upper, tuple(section.id for section in chosen) + minimum_ids[index:])
            if lower_key >= best_keys[-1]:
                return
        if index == len(groups):
            timetable = score_timetable(chosen, preferences)
            key = (-timetable.score, timetable.section_ids)
            position = bisect_left(best_keys, key)
            if position < limit:
                best_keys.insert(position, key)
                best.insert(position, timetable)
                if len(best) > limit:
                    best_keys.pop()
                    best.pop()
            return
        _, _, options = groups[index]
        for option in options:
            if examined >= max_combinations:
                search_limit_reached = True
                return
            examined += 1
            if occupied & masks[option.id]:
                continue
            chosen.append(option)
            backtrack(
                index + 1,
                chosen,
                occupied | masks[option.id],
                penalty | penalties[option.id],
                matched or option.instructor in wanted,
            )
            chosen.pop()
            if search_limit_reached:
                return

    backtrack(0, [], 0, 0, False)

    course_sets: Tuple[BlockingCourseSet, ...] = ()
    if not best and not search_limit_reached:
        # Infeasibility is already proven, so the set search has its own budget and running out
        # of it only means no set is named; it never makes the proof incomplete.
        course_sets, _ = _find_blocking_course_sets(groups, masks, max_combinations, True)

    return TimetableSearchResult(
        timetables=tuple(best),
        blocking_pairs=_find_blocking_pairs(groups)
        if not best and not search_limit_reached
        else (),
        blocking_course_sets=course_sets,
        unavailable_courses=tuple(unavailable),
        combinations_examined=examined,
        search_complete=not search_limit_reached,
        search_limit_reached=search_limit_reached,
    )


def _has_fitting_selection(
    groups: Sequence[Tuple[str, SectionKind, Tuple[Section, ...]]],
    masks: Dict[str, int],
    budget: int,
) -> Tuple[Optional[bool], int]:
    """Whether one section per group fits without overlap.

    Returns ``(None, spent)`` when ``budget`` ran out before the answer was known.
    """

    spent = 0

    def search(index: int, occupied: int) -> Optional[bool]:
        nonlocal spent
        if index == len(groups):
            return True
        for option in groups[index][2]:
            if spent >= budget:
                return None
            spent += 1
            if occupied & masks[option.id]:
                continue
            outcome = search(index + 1, occupied | masks[option.id])
            if outcome is not False:
                return outcome
        return False

    return search(0, 0), spent


def _find_blocking_course_sets(
    groups: Sequence[Tuple[str, SectionKind, Tuple[Section, ...]]],
    masks: Dict[str, int],
    budget: int,
    whole_set_infeasible: bool,
) -> Tuple[Tuple[BlockingCourseSet, ...], bool]:
    """The smallest groups of courses that cannot be scheduled together, ties by course code.

    Subsets grow from one course upward, so the first size with an infeasible subset is the
    smallest. ``whole_set_infeasible`` skips re-searching the full set when the caller already
    proved it. Returns ``(sets, budget exhausted)``; an exhausted budget returns no sets rather
    than a set that is not proven smallest.
    """

    codes = sorted({group[0] for group in groups})
    spent = 0
    for size in range(1, len(codes) + 1):
        found: List[BlockingCourseSet] = []
        for subset in combinations(codes, size):
            if size == len(codes) and whole_set_infeasible:
                fits: Optional[bool] = False
            else:
                chosen = [group for group in groups if group[0] in subset]
                fits, used = _has_fitting_selection(chosen, masks, budget - spent)
                spent += used
                if fits is None:
                    return (), True
            if fits is False:
                found.append(BlockingCourseSet(courses=subset, explanation=_explain(subset)))
        if found:
            return tuple(found), False
    return (), False


def _explain(courses: Tuple[str, ...]) -> str:
    if len(courses) == 1:
        return f"{courses[0]} has no combination of its own sections that avoids overlap"
    return (
        f"{', '.join(courses)} cannot all be scheduled together, "
        "although every smaller group of them can"
    )


def _occupancy_masks(
    groups: Sequence[Tuple[str, SectionKind, Tuple[Section, ...]]],
) -> Dict[str, int]:
    boundaries: Dict[Weekday, set] = {}
    for _, _, sections in groups:
        for section in sections:
            for slot in section.slots:
                boundaries.setdefault(slot.weekday, set()).update((slot.start, slot.end))
    indexes = {}
    offset = 0
    for day in Weekday:
        ordered = sorted(boundaries.get(day, ()))
        indexes[day] = {boundary: offset + index for index, boundary in enumerate(ordered)}
        offset += max(0, len(ordered) - 1)
    masks = {}
    for _, _, sections in groups:
        for section in sections:
            mask = 0
            for slot in section.slots:
                start = indexes[slot.weekday][slot.start]
                end = indexes[slot.weekday][slot.end]
                mask |= ((1 << (end - start)) - 1) << start
            masks[section.id] = mask
    return masks


def _preference_penalties(
    groups: Sequence[Tuple[str, SectionKind, Tuple[Section, ...]]], preferences: Preferences
) -> Tuple[Dict[str, int], Tuple[float, ...]]:
    weights = []
    if preferences.earliest_start is not None:
        weights.append(PREFERENCE_WEIGHTS["earliest_start"])
    if preferences.latest_end is not None:
        weights.append(PREFERENCE_WEIGHTS["latest_end"])
    weights.extend(PREFERENCE_WEIGHTS["free_day"] for _ in preferences.preferred_free_days)
    penalties = {}
    for _, _, sections in groups:
        for section in sections:
            failed = []
            if preferences.earliest_start is not None:
                failed.append(
                    any(slot.start < preferences.earliest_start for slot in section.slots)
                )
            if preferences.latest_end is not None:
                failed.append(any(slot.end > preferences.latest_end for slot in section.slots))
            failed.extend(
                any(slot.weekday == day for slot in section.slots)
                for day in preferences.preferred_free_days
            )
            penalties[section.id] = sum(
                1 << index for index, failure in enumerate(failed) if failure
            )
    return penalties, tuple(weights)


def score_timetable(
    sections: Sequence[Section],
    preferences: Optional[Preferences] = None,
) -> ScoredTimetable:
    """Score a feasible timetable, keeping the per-signal breakdown.

    The UI renders that breakdown, so the explanation cannot drift from the ranking.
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
