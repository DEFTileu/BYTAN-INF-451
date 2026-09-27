"""CatalogService.sections_by_course: grouping and ordering for the catalog list page."""

from __future__ import annotations

from app.domain.models import Catalog, Course, Section, SectionKind, Weekday
from app.services.catalog import CatalogService
from tests.conftest import slot


class _StubRepository:
    def __init__(self, catalog: Catalog) -> None:
        self._catalog = catalog

    def catalog(self) -> Catalog:
        return self._catalog


def _section(section_id: str, code: str, kind: SectionKind, number: str) -> Section:
    return Section(
        id=section_id,
        course_code=code,
        kind=kind,
        number=number,
        slots=(slot(Weekday.MONDAY, "09:00", "09:50"),),
        capacity=30,
        enrolled=0,
    )


def _service(*sections: Section, extra_courses: tuple = ()) -> CatalogService:
    codes = {s.course_code for s in sections} | set(extra_courses)
    catalog = Catalog(
        courses={c: Course(code=c, title=c, credits=5) for c in codes},
        sections={s.id: s for s in sections},
    )
    return CatalogService(repository=_StubRepository(catalog))  # type: ignore[arg-type]


def test_lectures_come_before_practices_then_by_number():
    # Ids chosen so that plain id order would interleave kinds: A-01P < A-02N.
    service = _service(
        _section("A-02P", "A", SectionKind.PRACTICE, "02"),
        _section("A-01P", "A", SectionKind.PRACTICE, "01"),
        _section("A-02N", "A", SectionKind.LECTURE, "02"),
        _section("A-01N", "A", SectionKind.LECTURE, "01"),
    )

    grouped = service.sections_by_course(["A"])

    assert [s.id for s in grouped["A"]] == ["A-01N", "A-02N", "A-01P", "A-02P"]


def test_a_course_without_sections_maps_to_an_empty_tuple_not_a_missing_key():
    service = _service(_section("A-01N", "A", SectionKind.LECTURE, "01"), extra_courses=("B",))

    grouped = service.sections_by_course(["A", "B"])

    assert set(grouped) == {"A", "B"}
    assert grouped["B"] == ()


def test_only_the_requested_courses_are_returned():
    service = _service(
        _section("A-01N", "A", SectionKind.LECTURE, "01"),
        _section("B-01N", "B", SectionKind.LECTURE, "01"),
    )

    grouped = service.sections_by_course(["B"])

    assert list(grouped) == ["B"]
    assert [s.course_code for s in grouped["B"]] == ["B"]


def test_an_empty_request_returns_an_empty_mapping():
    service = _service(_section("A-01N", "A", SectionKind.LECTURE, "01"))

    assert service.sections_by_course([]) == {}


def test_slots_within_a_section_run_by_weekday_then_start_time():
    unordered = Section(
        id="A-01N",
        course_code="A",
        kind=SectionKind.LECTURE,
        number="01",
        slots=(
            slot(Weekday.FRIDAY, "09:00", "09:50"),
            slot(Weekday.MONDAY, "14:00", "14:50"),
            slot(Weekday.SATURDAY, "08:00", "08:50"),
            slot(Weekday.MONDAY, "09:00", "09:50"),
            slot(Weekday.TUESDAY, "10:00", "10:50"),
        ),
        capacity=30,
    )
    service = _service(unordered)

    (shown,) = service.sections_by_course(["A"])["A"]

    # Calendar order, not the alphabet ("friday" < "monday" < "saturday" as strings).
    assert [(s.weekday, s.start.strftime("%H:%M")) for s in shown.slots] == [
        (Weekday.MONDAY, "09:00"),
        (Weekday.MONDAY, "14:00"),
        (Weekday.TUESDAY, "10:00"),
        (Weekday.FRIDAY, "09:00"),
        (Weekday.SATURDAY, "08:00"),
    ]
    assert unordered.slots[0].weekday == Weekday.FRIDAY  # the catalog itself is not mutated
