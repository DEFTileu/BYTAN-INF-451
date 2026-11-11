from __future__ import annotations

import pytest

from app.domain.models import SectionKind, Weekday
from tests.api.timetable_catalogs import serving_sections, two_day_lectures
from tests.conftest import section, slot


@pytest.mark.parametrize("field", ["preferred_free_days", "required_free_days"])
def test_invalid_weekday_is_a_validation_error(client, field):
    response = client.post(
        "/api/v1/timetable/build",
        json={"course_codes": ["INF271"], "preferences": {field: ["not-a-weekday"]}},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("path", ["/api/v1/timetable/build", "/api/v1/eligibility/check"])
def test_duplicate_course_codes_are_rejected(client, path):
    response = client.post(path, json={"course_codes": ["INF271", "INF271"]})

    assert response.status_code == 422


def test_live_timetable_route_preserves_unverified_component_metadata(client):
    from app.api.dependencies.services import get_timetable_service
    from app.services.timetable import TimetableService

    class UnverifiedService(TimetableService):
        @property
        def section_combinations_verified(self):
            return False

    client.app.dependency_overrides[get_timetable_service] = lambda: UnverifiedService()
    try:
        response = client.post("/api/v1/timetable/build", json={"course_codes": ["INF271"]})
        assert response.status_code == 200
        assert response.json()["section_combinations_verified"] is False
        assert "permitted pairings are unverified" in response.json()["construction_assumption"]
    finally:
        client.app.dependency_overrides.pop(get_timetable_service, None)


def _build(client, course_codes):
    return client.post("/api/v1/timetable/build", json={"course_codes": course_codes})


def test_three_way_clash_is_a_200_naming_the_course_set(client):
    with serving_sections(
        client, *two_day_lectures("A"), *two_day_lectures("B"), *two_day_lectures("C")
    ):
        pair_fits = _build(client, ["A", "B"])
        response = _build(client, ["C", "B", "A"])

    assert pair_fits.json()["found"] is True
    assert response.status_code == 200
    body = response.json()
    assert body["found"] is False
    assert body["blocking_pairs"] == []
    assert body["unavailable_courses"] == []
    assert body["search_complete"] is True
    assert len(body["blocking_course_sets"]) == 1
    blocking = body["blocking_course_sets"][0]
    assert blocking["courses"] == ["A", "B", "C"]
    assert "A, B, C" in blocking["explanation"]


def test_unavailable_course_still_reports_conflicts_among_the_others(client):
    with serving_sections(
        client,
        section(
            "X-01N", "X", SectionKind.LECTURE, slot(Weekday.TUESDAY, "09:00", "10:00"), enrolled=30
        ),
        section("A-01N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "09:00", "11:00")),
        section("B-01N", "B", SectionKind.LECTURE, slot(Weekday.MONDAY, "10:00", "12:00")),
    ):
        response = _build(client, ["X", "A", "B"])

    assert response.status_code == 200
    body = response.json()
    assert body["found"] is False
    assert body["timetables"] == []
    assert body["unavailable_courses"] == ["X"]
    assert [(p["first_course"], p["second_course"]) for p in body["blocking_pairs"]] == [("A", "B")]
    assert [c["courses"] for c in body["blocking_course_sets"]] == [["A", "B"]]


def test_feasible_request_is_unchanged_by_blocking_analysis(client):
    response = _build(client, ["INF271", "INF351", "MAT271", "INF372"])

    assert response.status_code == 200
    body = response.json()
    assert body["found"] is True
    assert body["timetables"]
    assert body["blocking_pairs"] == []
    assert body["blocking_course_sets"] == []
    assert body["unavailable_courses"] == []
