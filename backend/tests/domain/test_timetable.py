"""Conflict detection and timetable construction."""

from __future__ import annotations

from datetime import time

import pytest

from app.domain.models import Preferences, SectionKind, TimeSlot, Weekday
from app.domain.timetable import (
    build_timetables,
    find_conflicts,
    score_timetable,
    sections_conflict,
)
from tests.conftest import section, slot, tiny_catalog

MON = Weekday.MONDAY
TUE = Weekday.TUESDAY


# --- overlap, and the boundary that matters ----------------------------------


def test_back_to_back_slots_do_not_overlap():
    """10:00-11:00 and 11:00-12:00 are consecutive classes, not a clash. ``end`` is exclusive."""

    first = slot(MON, "10:00", "11:00")
    second = slot(MON, "11:00", "12:00")

    assert not first.overlaps(second)
    assert not second.overlaps(first)


def test_partial_overlap_is_a_conflict():
    assert slot(MON, "10:00", "11:00").overlaps(slot(MON, "10:30", "11:30"))


def test_same_time_on_different_days_is_not_a_conflict():
    assert not slot(MON, "10:00", "11:00").overlaps(slot(TUE, "10:00", "11:00"))


def test_a_slot_ending_before_it_starts_is_rejected():
    with pytest.raises(ValueError):
        TimeSlot(weekday=MON, start=time(12, 0), end=time(11, 0))


def test_find_conflicts_reports_every_pair_not_just_the_first():
    a = section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00"))
    b = section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00"))
    c = section("C-01N", "C", SectionKind.LECTURE, slot(MON, "10:30", "11:30"))

    conflicts = find_conflicts([a, b, c])

    assert len(conflicts) == 3
    assert all(conflict.describe() for conflict in conflicts)


def test_no_conflicts_in_a_clean_selection():
    a = section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00"))
    b = section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "11:00"))

    assert find_conflicts([a, b]) == ()
    assert not sections_conflict(a, b)


# --- the solver ---------------------------------------------------------------


def test_builds_a_timetable_with_one_lecture_and_one_practice_per_course():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(MON, "10:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
        section("B-01P", "B", SectionKind.PRACTICE, slot(TUE, "10:00", "11:00")),
    )

    result = build_timetables(["A", "B"], catalog)

    assert result.found
    best = result.timetables[0]
    assert len(best.sections) == 4
    assert find_conflicts(best.sections) == ()


def test_full_sections_are_never_offered():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section(
            "A-01P",
            "A",
            SectionKind.PRACTICE,
            slot(MON, "10:00", "11:00"),
            capacity=20,
            enrolled=20,
        ),
    )

    result = build_timetables(["A"], catalog)

    assert not result.found
    assert result.unavailable_courses == ("A",)


def test_no_timetable_names_the_blocking_pair():
    """ "No timetable found" is not actionable. The blocking pair is."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00")),
    )

    result = build_timetables(["A", "B"], catalog)

    assert not result.found
    assert len(result.blocking_pairs) == 1
    pair = result.blocking_pairs[0]
    assert {pair.first_course, pair.second_course} == {"A", "B"}
    assert "overlaps" in pair.explanation


def test_a_pair_that_only_sometimes_clashes_is_not_blocking():
    """An alternative exists, so the search succeeds and nothing is reported as blocking."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00")),
        section("B-02N", "B", SectionKind.LECTURE, slot(TUE, "10:00", "12:00")),
    )

    result = build_timetables(["A", "B"], catalog)

    assert result.found
    assert result.blocking_pairs == ()


def test_empty_course_list_returns_nothing_rather_than_failing():
    assert build_timetables([], tiny_catalog()).timetables == ()


def test_results_are_deterministic():
    """The same input must rank the same way every run — a demo and an eval both depend on it."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-02N", "A", SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "11:00", "12:00")),
    )

    first = build_timetables(["A", "B"], catalog, limit=5)
    second = build_timetables(["A", "B"], catalog, limit=5)

    assert [t.section_ids for t in first.timetables] == [t.section_ids for t in second.timetables]


def test_limit_caps_the_number_returned():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-02N", "A", SectionKind.LECTURE, slot(MON, "11:00", "12:00")),
        section("A-03N", "A", SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
    )

    assert len(build_timetables(["A"], catalog, limit=2).timetables) == 2


# --- preference scoring --------------------------------------------------------


def test_preferences_rank_but_never_exclude():
    """A soft preference orders feasible timetables; it can never make one infeasible."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "08:00", "09:00")),
        section("A-02N", "A", SectionKind.LECTURE, slot(MON, "11:00", "12:00")),
    )

    result = build_timetables(["A"], catalog, Preferences(earliest_start=time(10, 0)), limit=5)

    assert len(result.timetables) == 2  # the 08:00 option is still offered
    assert result.timetables[0].section_ids == ("A-02N",)  # but ranked below


def test_free_day_preference_is_scored_with_its_reason():
    early = section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00"))

    scored = score_timetable([early], Preferences(preferred_free_days=(Weekday.FRIDAY,)))

    assert "free_friday" in scored.satisfied
    detail = next(s for s in scored.scores if s.signal == "free_friday")
    assert detail.detail  # every score explains itself


def test_gaps_between_classes_reduce_the_score():
    tight = [
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "11:00")),
    ]
    loose = [
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "15:00", "16:00")),
    ]

    assert score_timetable(tight).score > score_timetable(loose).score


# --- against the committed fixture -----------------------------------------------


def test_the_fixture_study_plan_has_a_feasible_timetable(student, catalog):
    """If this fails the demo has no happy path — the fixture is wrong, not the solver."""

    result = build_timetables(list(student.study_plan), catalog, limit=3)

    assert result.found
    assert find_conflicts(result.timetables[0].sections) == ()
