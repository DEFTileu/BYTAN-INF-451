from __future__ import annotations

from datetime import time
from itertools import product
from random import Random

import pytest

from app.domain.models import Preferences, SectionKind, TimeSlot, Weekday
from app.domain.timetable import build_timetables, find_conflicts, score_timetable
from tests.conftest import section, slot, tiny_catalog


def _exhaustive(codes, catalog, preferences, limit):
    groups = []
    for code in codes:
        for kind in SectionKind:
            offered = catalog.sections_for(code, kind)
            if not offered:
                continue
            options = tuple(
                s
                for s in offered
                if not s.is_full
                and s.slots
                and all(
                    meeting.weekday not in preferences.required_free_days for meeting in s.slots
                )
            )
            if not options:
                return ()
            groups.append(options)
    groups.sort(key=len)
    solutions = [
        score_timetable(selected, preferences)
        for selected in product(*groups)
        if not find_conflicts(selected)
    ]
    solutions.sort(key=lambda result: (-result.score, result.section_ids))
    return tuple(solutions[:limit])


@pytest.mark.parametrize("seed", range(30))
def test_bounded_search_matches_exhaustive_oracle_with_all_preferences(seed):
    random = Random(seed)
    sections = []
    for code, kind in (
        ("A", SectionKind.LECTURE),
        ("A", SectionKind.PRACTICE),
        ("B", SectionKind.LECTURE),
        ("B", SectionKind.LAB),
    ):
        for index in range(3):
            start = random.randrange(8, 15)
            meetings = [slot(random.choice(tuple(Weekday)), f"{start}:00", f"{start + 1}:00")]
            if index == 1:
                meetings.append(slot(Weekday.FRIDAY, "16:00", "17:00"))
            sections.append(
                section(
                    f"{code}-{index}{kind.value}",
                    code,
                    kind,
                    *meetings,
                    instructor="Preferred" if index == 2 else "Other",
                    enrolled=30 if index == 0 and seed % 4 == 0 else 0,
                )
            )
    catalog = tiny_catalog(*sections)
    preferences = Preferences(
        earliest_start=time(10),
        latest_end=time(16),
        preferred_free_days=(Weekday.MONDAY, Weekday.FRIDAY),
        required_free_days=(Weekday.SATURDAY,) if seed % 3 == 0 else (),
        preferred_instructors=("Preferred",),
    )
    codes = ["A", "B"] if seed % 2 else ["B", "A"]

    result = build_timetables(codes, catalog, preferences, limit=5)

    assert result.search_complete
    assert not result.search_limit_reached
    assert result.timetables == _exhaustive(codes, catalog, preferences, 5)


def test_search_budget_counts_partial_attempts_and_reports_unknown_no_solution():
    catalog = tiny_catalog(
        section("A-1N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "9:00", "10:00")),
        section("B-1N", "B", SectionKind.LECTURE, slot(Weekday.TUESDAY, "9:00", "10:00")),
    )

    result = build_timetables(["A", "B"], catalog, max_combinations=1)

    assert not result.found
    assert not result.search_complete
    assert result.search_limit_reached
    assert result.combinations_examined == 1
    assert result.blocking_pairs == ()


def test_search_budget_preserves_valid_candidates_without_claiming_best():
    catalog = tiny_catalog(
        section("A-1N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "9:00", "10:00")),
        section("A-2N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "11:00", "12:00")),
        section("B-1N", "B", SectionKind.LECTURE, slot(Weekday.TUESDAY, "9:00", "10:00")),
    )

    result = build_timetables(["A", "B"], catalog, limit=5, max_combinations=2)

    assert result.found
    assert not result.search_complete
    assert result.search_limit_reached
    assert result.combinations_examined == 2
    assert all(not find_conflicts(t.sections) for t in result.timetables)


def test_exact_budget_at_end_of_complete_search_is_not_exhaustion():
    catalog = tiny_catalog(
        section("A-1N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "9:00", "10:00")),
    )

    result = build_timetables(["A"], catalog, max_combinations=1)

    assert result.found and result.search_complete
    assert not result.search_limit_reached


def test_compactness_can_improve_when_a_later_section_fills_a_gap():
    catalog = tiny_catalog(
        section("A-1N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "9:00", "10:00")),
        section("B-1N", "B", SectionKind.LECTURE, slot(Weekday.MONDAY, "11:00", "12:00")),
        section("C-1N", "C", SectionKind.LECTURE, slot(Weekday.TUESDAY, "10:00", "11:00")),
        section("C-2N", "C", SectionKind.LECTURE, slot(Weekday.MONDAY, "10:00", "11:00")),
    )

    result = build_timetables(["A", "B", "C"], catalog, limit=1)

    assert result.timetables == _exhaustive(["A", "B", "C"], catalog, Preferences(), 1)
    assert result.timetables[0].section_ids[-1] == "C-2N"


def test_interval_compression_preserves_subminute_boundaries_and_multislot_overlap():
    catalog = tiny_catalog(
        section(
            "A-1N",
            "A",
            SectionKind.LECTURE,
            TimeSlot(Weekday.MONDAY, time(9, 0, 1), time(9, 0, 20)),
            TimeSlot(Weekday.TUESDAY, time(9), time(10)),
        ),
        section(
            "B-1N",
            "B",
            SectionKind.LECTURE,
            TimeSlot(Weekday.MONDAY, time(9, 0, 20), time(9, 0, 30)),
        ),
        section(
            "B-2N",
            "B",
            SectionKind.LECTURE,
            TimeSlot(Weekday.MONDAY, time(9, 0, 19), time(9, 0, 30)),
        ),
    )

    result = build_timetables(["A", "B"], catalog)

    assert len(result.timetables) == 1
    assert "B-1N" in result.timetables[0].section_ids


def test_tie_pruning_proves_top_k_without_visiting_all_combinations():
    sections = [
        section(
            f"{code}-{index:02}N",
            code,
            SectionKind.LECTURE,
            slot(Weekday.MONDAY, f"{9 + course}:00", f"{10 + course}:00"),
        )
        for course, code in enumerate(("A", "B", "C", "D", "E", "F"))
        for index in range(6)
    ]
    catalog = tiny_catalog(*sections)

    result = build_timetables(["A", "B", "C", "D", "E", "F"], catalog, limit=5)

    assert result.search_complete
    assert len(result.timetables) == 5
    assert result.combinations_examined < 100


def test_reversed_catalog_insertion_keeps_the_exhaustive_tie_order():
    sections = [
        section(
            f"{code}-{index}N",
            code,
            SectionKind.LECTURE,
            slot(Weekday.MONDAY, f"{9 + course}:00", f"{10 + course}:00"),
        )
        for course, code in enumerate(("A", "B", "C"))
        for index in range(3)
    ]
    catalog = tiny_catalog(*reversed(sections))

    result = build_timetables(["C", "A", "B"], catalog, limit=5)

    assert result.timetables == _exhaustive(["C", "A", "B"], catalog, Preferences(), 5)
