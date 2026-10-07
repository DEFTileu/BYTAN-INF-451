from __future__ import annotations

import pytest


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
