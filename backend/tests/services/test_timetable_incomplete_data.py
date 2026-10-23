"""TimetableService.build refuses to turn missing section data into "unavailable"."""

from __future__ import annotations

import pytest

from app.api.dependencies.services import get_timetable_service
from app.core.errors import DataUnavailableError
from app.domain.models import Catalog, SectionKind, Weekday
from app.services.timetable import TimetableService
from tests.conftest import section, slot

LECTURE = SectionKind.LECTURE
MONDAY_10 = slot(Weekday.MONDAY, "10:00", "11:00")


def _service(*sections):
    catalog = Catalog(sections={s.id: s for s in sections})

    class Source:
        section_combinations_verified = True

        def get_course(self, code):
            return code

        def catalog(self):
            return catalog

    return TimetableService(Source())


def test_missing_meeting_times_are_data_unavailable():
    service = _service(section("A-1N", "A", LECTURE, capacity=30))

    with pytest.raises(DataUnavailableError) as caught:
        service.build(["A"])

    assert caught.value.details == {
        "missing_schedule_section_ids": ["A-1N"],
        "unknown_capacity_section_ids": [],
    }


def test_unknown_capacity_is_data_unavailable():
    service = _service(section("A-1N", "A", LECTURE, MONDAY_10, capacity=0))

    with pytest.raises(DataUnavailableError) as caught:
        service.build(["A"])

    assert caught.value.details == {
        "missing_schedule_section_ids": [],
        "unknown_capacity_section_ids": ["A-1N"],
    }


def test_truly_full_section_is_still_proven_unavailable():
    service = _service(section("A-1N", "A", LECTURE, MONDAY_10, capacity=30, enrolled=30))

    result = service.build(["A"])

    assert result.unavailable_courses == ("A",)
    assert result.search_complete


def test_mixed_complete_and_incomplete_alternatives_are_data_unavailable():
    service = _service(
        section("A-1N", "A", LECTURE, MONDAY_10),
        section("A-2N", "A", LECTURE),
    )

    with pytest.raises(DataUnavailableError):
        service.build(["A"])


@pytest.mark.parametrize(
    "bad", [section("A-1N", "A", LECTURE), section("A-1N", "A", LECTURE, MONDAY_10, capacity=0)]
)
def test_api_returns_the_error_envelope_not_found_false(client, bad):
    client.app.dependency_overrides[get_timetable_service] = lambda: _service(bad)
    try:
        response = client.post("/api/v1/timetable/build", json={"course_codes": ["A"]})
    finally:
        client.app.dependency_overrides.pop(get_timetable_service, None)

    assert response.status_code == 503
    assert "found" not in response.json()
    assert "A-1N" in str(response.json())
