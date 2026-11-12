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


def test_a_section_listed_twice_does_not_conflict_with_itself():
    a = section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00"))

    assert find_conflicts([a, a]) == ()


def test_duplicate_ids_do_not_hide_a_real_conflict():
    a = section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00"))
    b = section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00"))

    conflicts = find_conflicts([a, b, a])

    assert [c.section_ids for c in conflicts] == [("A-01N", "B-01N")]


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


def test_a_course_whose_only_lecture_and_practice_clash_names_that_pair():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(MON, "10:00", "12:00")),
    )

    result = build_timetables(["A"], catalog)

    assert not result.found
    assert len(result.blocking_pairs) == 1
    pair = result.blocking_pairs[0]
    assert {pair.first_section_id, pair.second_section_id} == {"A-01N", "A-01P"}
    assert pair.first_course == pair.second_course == "A"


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


# --- lab sections ---------------------------------------------------------------


def test_a_course_with_a_lab_gets_lecture_practice_and_lab():
    """A course that offers a lab must contribute all three groups, not just N and P."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(MON, "10:00", "11:00")),
        section("A-01L", "A", SectionKind.LAB, slot(TUE, "09:00", "10:00")),
    )

    result = build_timetables(["A"], catalog)

    assert result.found
    best = result.timetables[0]
    assert len(best.sections) == 3
    assert {s.kind for s in best.sections} == {
        SectionKind.LECTURE,
        SectionKind.PRACTICE,
        SectionKind.LAB,
    }
    assert find_conflicts(best.sections) == ()


def test_a_course_without_a_lab_is_unaffected():
    """Courses that never offered a lab keep working exactly as before."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(MON, "10:00", "11:00")),
    )

    result = build_timetables(["A"], catalog)

    assert result.found
    assert len(result.timetables[0].sections) == 2


def test_a_full_lab_section_makes_the_course_unavailable():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(MON, "10:00", "11:00")),
        section(
            "A-01L", "A", SectionKind.LAB, slot(TUE, "09:00", "10:00"), capacity=10, enrolled=10
        ),
    )

    result = build_timetables(["A"], catalog)

    assert not result.found
    assert result.unavailable_courses == ("A",)


# --- hard day-off (required_free_days) -------------------------------------------


def test_required_free_day_eliminates_the_only_section_and_the_course_becomes_unavailable():
    """A hard day-off is not a ranking signal — it removes the section from consideration
    entirely, and a course left with nothing usable surfaces via ``unavailable_courses``, exactly
    like a full section."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
    )

    result = build_timetables(["A"], catalog, Preferences(required_free_days=(MON,)))

    assert not result.found
    assert result.unavailable_courses == ("A",)


def test_required_free_day_still_finds_a_timetable_when_an_alternative_exists():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-02N", "A", SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
    )

    result = build_timetables(["A"], catalog, Preferences(required_free_days=(MON,)))

    assert result.found
    assert result.timetables[0].section_ids == ("A-02N",)
    for timetable in result.timetables:
        assert all(slot.weekday != MON for s in timetable.sections for slot in s.slots)


def test_required_free_day_is_hard_not_soft_it_never_appears_as_a_ranking_reason():
    """The hard constraint is enforced in section selection, not in ``score_timetable`` — it must
    not show up as a satisfied/unsatisfied preference signal alongside the soft ones."""

    scored = score_timetable(
        [section("A-01N", "A", SectionKind.LECTURE, slot(TUE, "09:00", "10:00"))],
        Preferences(required_free_days=(MON,)),
    )

    assert all("required" not in s.signal and "mon" not in s.signal for s in scored.scores)


def test_required_and_preferred_free_days_are_independent():
    """Preferred (soft) and required (hard) free days can both be set and do not interfere."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-02N", "A", SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
        section("A-03N", "A", SectionKind.LECTURE, slot(Weekday.WEDNESDAY, "09:00", "10:00")),
    )

    result = build_timetables(
        ["A"],
        catalog,
        Preferences(required_free_days=(MON,), preferred_free_days=(TUE,)),
    )

    assert result.found
    # Monday is excluded outright by the hard constraint, so only Tuesday's and Wednesday's
    # sections are even candidates. Of those, Wednesday's leaves Tuesday free, satisfying the
    # soft preference, so it ranks first.
    assert result.timetables[0].section_ids == ("A-03N",)
    assert all("A-01N" not in t.section_ids for t in result.timetables)


def test_hard_day_off_eliminating_only_the_lab_still_makes_the_whole_course_unavailable():
    """A 3-kind course where the hard day-off only knocks out the lab's sole option.

    Lecture and practice each remain viable on their own, but ``_required_groups`` must still
    report the whole course as unavailable rather than silently building a timetable that drops
    the lab — this is the ``course_unavailable=True; break`` plus "strip already-added groups"
    behaviour, not just the single-group case the earlier tests cover.
    """

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(TUE, "09:00", "10:00")),
        section("A-01L", "A", SectionKind.LAB, slot(Weekday.WEDNESDAY, "09:00", "10:00")),
    )

    result = build_timetables(["A"], catalog, Preferences(required_free_days=(Weekday.WEDNESDAY,)))

    assert not result.found
    assert result.timetables == ()
    assert result.unavailable_courses == ("A",)


def test_a_section_with_a_slot_on_the_required_day_is_excluded_entirely():
    """A multi-slot section is an all-or-nothing candidate.

    ``A-01N`` meets on both Monday (the hard day-off) and Wednesday. Only the Monday slot
    touches the required-free day, but the whole section must still be dropped — not "kept, with
    the Monday meeting quietly ignored". ``A-02N`` never touches Monday, so it is the only
    section left standing.
    """

    catalog = tiny_catalog(
        section(
            "A-01N",
            "A",
            SectionKind.LECTURE,
            slot(MON, "09:00", "10:00"),
            slot(Weekday.WEDNESDAY, "09:00", "10:00"),
        ),
        section("A-02N", "A", SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
    )

    result = build_timetables(["A"], catalog, Preferences(required_free_days=(MON,)))

    assert result.found
    assert result.timetables[0].section_ids == ("A-02N",)
    assert all("A-01N" not in t.section_ids for t in result.timetables)


def test_multiple_required_free_days_exclude_sections_on_either_and_a_spanning_section():
    """More than one hard day-off at once: a section is excluded if it meets on *any* of them,
    and a course whose only section spans both required days has nothing viable at all."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section("A-02N", "A", SectionKind.LECTURE, slot(Weekday.WEDNESDAY, "09:00", "10:00")),
        section("A-03N", "A", SectionKind.LECTURE, slot(Weekday.FRIDAY, "09:00", "10:00")),
        section(
            "B-01N",
            "B",
            SectionKind.LECTURE,
            slot(MON, "09:00", "10:00"),
            slot(Weekday.WEDNESDAY, "11:00", "12:00"),
        ),
    )

    result = build_timetables(
        ["A", "B"],
        catalog,
        Preferences(required_free_days=(MON, Weekday.WEDNESDAY)),
    )

    assert not result.found
    assert result.timetables == ()
    assert result.unavailable_courses == ("B",)


def test_unscheduled_section_cannot_prove_a_conflict_free_timetable():
    catalog = tiny_catalog(section("A-1N", "A", SectionKind.LECTURE))

    result = build_timetables(["A"], catalog)

    assert not result.found
    assert result.unavailable_courses == ("A",)


def test_duplicate_courses_do_not_duplicate_required_sections():
    catalog = tiny_catalog(section("A-1N", "A", SectionKind.LECTURE, slot(MON, "09:00", "10:00")))

    result = build_timetables(["A", "A"], catalog)

    assert result.found
    assert result.timetables[0].section_ids == ("A-1N",)


# --- against the committed fixture -----------------------------------------------


def test_the_fixture_study_plan_has_a_feasible_timetable(student, catalog):
    """If this fails the demo has no happy path — the fixture is wrong, not the solver."""

    result = build_timetables(list(student.study_plan), catalog, limit=3)

    assert result.found
    assert find_conflicts(result.timetables[0].sections) == ()


def test_the_fixture_study_plan_includes_the_lab_course(student, catalog):
    """INF372 offers a lab in the committed fixture; the winning timetable must include it."""

    result = build_timetables(list(student.study_plan), catalog, limit=3)

    assert result.found
    assert any(
        s.course_code == "INF372" and s.kind == SectionKind.LAB
        for s in result.timetables[0].sections
    )


# --- joint clashes and unavailable courses --------------------------------------


def _two_day_lectures(code: str):
    """One lecture on Monday 09:00 and one on Tuesday 09:00."""

    return (
        section(f"{code}-01N", code, SectionKind.LECTURE, slot(MON, "09:00", "10:00")),
        section(f"{code}-02N", code, SectionKind.LECTURE, slot(TUE, "09:00", "10:00")),
    )


def test_three_courses_that_only_clash_together_are_named_as_a_set():
    catalog = tiny_catalog(
        *_two_day_lectures("A"), *_two_day_lectures("B"), *_two_day_lectures("C")
    )

    assert build_timetables(["A", "B"], catalog).found
    result = build_timetables(["A", "B", "C"], catalog)

    assert not result.found
    assert result.blocking_pairs == ()
    assert result.unavailable_courses == ()
    assert result.search_complete
    assert [c.courses for c in result.blocking_course_sets] == [("A", "B", "C")]
    assert "A, B, C" in result.blocking_course_sets[0].explanation


def test_joint_clash_names_only_the_smallest_sets_in_course_code_order():
    catalog = tiny_catalog(
        *_two_day_lectures("D"),
        *_two_day_lectures("C"),
        *_two_day_lectures("B"),
        *_two_day_lectures("A"),
    )

    forward = build_timetables(["A", "B", "C", "D"], catalog)
    shuffled = build_timetables(["D", "B", "A", "C"], catalog)

    assert [c.courses for c in forward.blocking_course_sets] == [
        ("A", "B", "C"),
        ("A", "B", "D"),
        ("A", "C", "D"),
        ("B", "C", "D"),
    ]
    assert forward.blocking_course_sets == shuffled.blocking_course_sets


def test_an_extra_course_that_fits_is_not_part_of_the_blocking_set():
    catalog = tiny_catalog(
        *_two_day_lectures("A"),
        *_two_day_lectures("B"),
        *_two_day_lectures("C"),
        section("E-01N", "E", SectionKind.LECTURE, slot(Weekday.WEDNESDAY, "09:00", "10:00")),
    )

    result = build_timetables(["E", "A", "B", "C"], catalog)

    assert [c.courses for c in result.blocking_course_sets] == [("A", "B", "C")]


def test_a_blocking_pair_is_also_reported_as_the_smallest_set():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00")),
        *_two_day_lectures("C"),
    )

    result = build_timetables(["A", "B", "C"], catalog)

    assert len(result.blocking_pairs) == 1
    assert [c.courses for c in result.blocking_course_sets] == [("A", "B")]


def test_a_course_that_clashes_with_itself_is_a_set_of_one():
    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("A-01P", "A", SectionKind.PRACTICE, slot(MON, "10:00", "12:00")),
        *_two_day_lectures("B"),
    )

    result = build_timetables(["A", "B"], catalog)

    assert [c.courses for c in result.blocking_course_sets] == [("A",)]


def test_a_feasible_request_reports_no_blocking_sets():
    catalog = tiny_catalog(*_two_day_lectures("A"), *_two_day_lectures("B"))

    result = build_timetables(["A", "B"], catalog)

    assert result.found
    assert result.blocking_pairs == ()
    assert result.blocking_course_sets == ()


def test_set_search_running_out_of_budget_leaves_the_proof_and_pairs_intact():
    """The main search proves infeasibility just inside the cap; naming sets needs more attempts
    than that, but it must not turn a proven answer into an incomplete one."""

    catalog = tiny_catalog(
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00")),
        *_two_day_lectures("C"),
        *_two_day_lectures("D"),
        *_two_day_lectures("E"),
    )
    codes = ["A", "B", "C", "D", "E"]
    roomy = build_timetables(codes, catalog)
    assert [c.courses for c in roomy.blocking_course_sets] == [("A", "B")]

    tight = build_timetables(codes, catalog, max_combinations=roomy.combinations_examined)

    assert not tight.found
    assert tight.search_complete and not tight.search_limit_reached
    assert tight.combinations_examined == roomy.combinations_examined
    assert tight.blocking_pairs == roomy.blocking_pairs and len(tight.blocking_pairs) == 1
    assert tight.blocking_course_sets == ()


def test_an_unavailable_course_does_not_hide_a_clash_among_the_others():
    catalog = tiny_catalog(
        section("X-01N", "X", SectionKind.LECTURE, slot(TUE, "09:00", "10:00"), enrolled=30),
        section("A-01N", "A", SectionKind.LECTURE, slot(MON, "09:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(MON, "10:00", "12:00")),
    )

    result = build_timetables(["X", "A", "B"], catalog)

    assert not result.found
    assert result.timetables == ()
    assert result.unavailable_courses == ("X",)
    assert len(result.blocking_pairs) == 1
    assert {result.blocking_pairs[0].first_course, result.blocking_pairs[0].second_course} == {
        "A",
        "B",
    }
    assert [c.courses for c in result.blocking_course_sets] == [("A", "B")]


def test_an_unavailable_course_alongside_a_joint_clash_names_the_set():
    catalog = tiny_catalog(
        section("X-01N", "X", SectionKind.LECTURE, slot(TUE, "09:00", "10:00"), enrolled=30),
        *_two_day_lectures("A"),
        *_two_day_lectures("B"),
        *_two_day_lectures("C"),
    )

    result = build_timetables(["X", "A", "B", "C"], catalog)

    assert result.unavailable_courses == ("X",)
    assert result.blocking_pairs == ()
    assert [c.courses for c in result.blocking_course_sets] == [("A", "B", "C")]


def test_an_unavailable_course_with_compatible_others_builds_no_partial_timetable():
    catalog = tiny_catalog(
        section("X-01N", "X", SectionKind.LECTURE, slot(TUE, "09:00", "10:00"), enrolled=30),
        *_two_day_lectures("A"),
        *_two_day_lectures("B"),
    )

    result = build_timetables(["X", "A", "B"], catalog)

    assert not result.found
    assert result.timetables == ()
    assert result.unavailable_courses == ("X",)
    assert result.blocking_pairs == ()
    assert result.blocking_course_sets == ()
