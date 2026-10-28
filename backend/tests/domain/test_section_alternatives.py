"""Alternative sections offered when a selection has a conflict."""

from __future__ import annotations

from app.domain.models import SectionKind, Weekday
from app.domain.timetable import find_conflicts, suggest_alternative_sections
from tests.conftest import section, slot, tiny_catalog

MON = Weekday.MONDAY
TUE = Weekday.TUESDAY
WED = Weekday.WEDNESDAY
FRI = Weekday.FRIDAY

N = SectionKind.LECTURE
P = SectionKind.PRACTICE


def _ids(found):
    return {item.section_id: tuple(s.id for s in item.alternatives) for item in found}


def test_a_clean_selection_gets_no_suggestions():
    a = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    b = section("B200-01N", "B200", N, slot(MON, "10:00", "11:00"))

    assert suggest_alternative_sections([a, b], tiny_catalog(a, b)) == ()


def test_each_conflicting_section_gets_same_course_and_kind_replacements():
    a1 = section("A100-01P", "A100", P, slot(MON, "09:00", "10:00"))
    a2 = section("A100-02P", "A100", P, slot(TUE, "09:00", "10:00"))
    a_lecture = section("A100-01N", "A100", N, slot(WED, "09:00", "10:00"))
    b1 = section("B200-01P", "B200", P, slot(MON, "09:30", "10:30"))
    b2 = section("B200-02P", "B200", P, slot(FRI, "12:00", "13:00"))
    catalog = tiny_catalog(a1, a2, a_lecture, b1, b2)

    found = suggest_alternative_sections([a1, b1], catalog)

    assert _ids(found) == {"A100-01P": ("A100-02P",), "B200-01P": ("B200-02P",)}
    assert found[0].course_code == "A100" and found[0].kind is P


def test_a_replacement_must_clear_every_conflict_of_the_section_it_replaces():
    """Swapping only that section must leave the selection conflict-free."""

    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "11:00"))
    clears_one = section("A100-02N", "A100", N, slot(TUE, "09:00", "10:00"))
    clears_both = section("A100-03N", "A100", N, slot(FRI, "09:00", "10:00"))
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"), slot(TUE, "09:00", "10:00"))
    c = section("C300-01N", "C300", N, slot(MON, "10:00", "11:00"))
    catalog = tiny_catalog(a1, clears_one, clears_both, b, c)

    found = _ids(suggest_alternative_sections([a1, b, c], catalog))

    assert found["A100-01N"] == ("A100-03N",)
    swapped = [catalog.sections["A100-03N"], b, c]
    assert find_conflicts(swapped) == ()


def test_full_and_unscheduled_sections_are_never_offered():
    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    full = section("A100-02N", "A100", N, slot(TUE, "09:00", "10:00"), capacity=20, enrolled=20)
    unknown_seats = section("A100-03N", "A100", N, slot(TUE, "11:00", "12:00"), capacity=0)
    unscheduled = section("A100-04N", "A100", N)
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"))
    catalog = tiny_catalog(a1, full, unknown_seats, unscheduled, b)

    found = suggest_alternative_sections([a1, b], catalog)

    assert _ids(found)["A100-01N"] == ()
    assert found[0].unverified == ("A100-03N", "A100-04N")


def test_unknown_seats_are_unverified_only_when_the_section_would_otherwise_fit():
    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    clashes = section("A100-02N", "A100", N, slot(MON, "09:00", "10:00"), capacity=0)
    on_day_off = section("A100-03N", "A100", N, slot(FRI, "09:00", "10:00"), capacity=0)
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"))
    catalog = tiny_catalog(a1, clashes, on_day_off, b)

    found = suggest_alternative_sections([a1, b], catalog, required_free_days={FRI})

    assert found[0].alternatives == ()
    assert found[0].unverified == ()


def test_a_back_to_back_replacement_is_offered():
    """``end`` is exclusive: a replacement ending as another selected class starts fits."""

    a1 = section("A100-01N", "A100", N, slot(MON, "10:00", "11:00"))
    before = section("A100-02N", "A100", N, slot(MON, "09:00", "10:00"))
    after = section("A100-03N", "A100", N, slot(MON, "11:00", "12:00"))
    b = section("B200-01N", "B200", N, slot(MON, "10:00", "11:00"))
    catalog = tiny_catalog(a1, before, after, b)

    found = _ids(suggest_alternative_sections([a1, b], catalog))

    assert found["A100-01N"] == ("A100-02N", "A100-03N")


def test_required_free_days_exclude_a_replacement():
    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    on_friday = section("A100-02N", "A100", N, slot(FRI, "09:00", "10:00"))
    on_tuesday = section("A100-03N", "A100", N, slot(TUE, "09:00", "10:00"))
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"))
    catalog = tiny_catalog(a1, on_friday, on_tuesday, b)

    found = _ids(
        suggest_alternative_sections([a1, b], catalog, required_free_days=frozenset({FRI}))
    )

    assert found["A100-01N"] == ("A100-03N",)


def test_no_replacement_is_reported_as_an_empty_list():
    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"))

    found = suggest_alternative_sections([a1, b], tiny_catalog(a1, b))

    assert _ids(found) == {"A100-01N": (), "B200-01N": ()}


def test_a_repeated_section_is_considered_once_and_never_offered_back():
    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    a2 = section("A100-02N", "A100", N, slot(TUE, "09:00", "10:00"))
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"))
    catalog = tiny_catalog(a1, a2, b)

    found = suggest_alternative_sections([a1, a1, b], catalog)

    assert [item.section_id for item in found] == ["A100-01N", "B200-01N"]
    assert _ids(found)["A100-01N"] == ("A100-02N",)


def test_suggestions_are_in_catalog_order_and_deterministic():
    a1 = section("A100-01N", "A100", N, slot(MON, "09:00", "10:00"))
    a3 = section("A100-03N", "A100", N, slot(WED, "09:00", "10:00"))
    a2 = section("A100-02N", "A100", N, slot(TUE, "09:00", "10:00"))
    b = section("B200-01N", "B200", N, slot(MON, "09:00", "10:00"))
    catalog = tiny_catalog(a1, a3, a2, b)

    first = suggest_alternative_sections([b, a1], catalog)
    second = suggest_alternative_sections([b, a1], catalog)

    assert first == second
    assert [item.section_id for item in first] == ["B200-01N", "A100-01N"]
    assert _ids(first)["A100-01N"] == ("A100-02N", "A100-03N")
