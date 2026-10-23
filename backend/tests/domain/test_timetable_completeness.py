"""Incomplete section data is reported, never read as proven unavailability."""

from __future__ import annotations

from app.domain.models import Catalog, SectionKind, Weekday
from app.domain.timetable import build_timetables, find_incomplete_sections
from tests.conftest import section, slot

MON = Weekday.MONDAY
LECTURE = SectionKind.LECTURE


def _catalog(*sections):
    return Catalog(sections={s.id: s for s in sections})


def test_missing_meeting_times_are_reported():
    catalog = _catalog(section("A-1N", "A", LECTURE))

    result = find_incomplete_sections(["A"], catalog)

    assert result.missing_schedule_section_ids == ("A-1N",)
    assert result


def test_zero_capacity_is_unknown_capacity_not_full():
    catalog = _catalog(section("A-1N", "A", LECTURE, slot(MON, "10:00", "11:00"), capacity=0))

    result = find_incomplete_sections(["A"], catalog)

    assert result.unknown_capacity_section_ids == ("A-1N",)
    assert not result.missing_schedule_section_ids


def test_genuinely_full_section_is_complete_data():
    catalog = _catalog(
        section("A-1N", "A", LECTURE, slot(MON, "10:00", "11:00"), capacity=30, enrolled=30)
    )

    assert not find_incomplete_sections(["A"], catalog)
    result = build_timetables(["A"], catalog)
    assert not result.found
    assert result.unavailable_courses == ("A",)
    assert result.search_complete


def test_mixed_complete_and_incomplete_alternatives_are_flagged():
    catalog = _catalog(
        section("A-1N", "A", LECTURE, slot(MON, "10:00", "11:00")),
        section("A-2N", "A", LECTURE),
    )

    assert find_incomplete_sections(["A"], catalog).missing_schedule_section_ids == ("A-2N",)


def test_only_requested_courses_are_inspected():
    catalog = _catalog(
        section("A-1N", "A", LECTURE, slot(MON, "10:00", "11:00")),
        section("B-1N", "B", LECTURE),
    )

    assert not find_incomplete_sections(["A"], catalog)


def test_complete_infeasible_data_still_reports_a_proven_clash():
    catalog = _catalog(
        section("A-1N", "A", LECTURE, slot(MON, "10:00", "11:00")),
        section("B-1N", "B", LECTURE, slot(MON, "10:30", "11:30")),
    )

    assert not find_incomplete_sections(["A", "B"], catalog)
    result = build_timetables(["A", "B"], catalog)
    assert not result.found
    assert result.search_complete
    assert result.blocking_pairs
