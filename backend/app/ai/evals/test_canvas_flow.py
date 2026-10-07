"""The live-facing assistant proposes engine results, never silently applies a plan."""

from dataclasses import replace
from datetime import time

import pytest

from app.ai.orchestration.openrouter import safe_request_text
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.schemas.timetable import PreferencesRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


def assistant(repository=None, extractor=None):
    repository = repository or FixtureRepository()
    return AssistantService(repository, StudentResolver(CatalogService(repository)), extractor)


@pytest.mark.parametrize(
    "message",
    [
        "Build timetable INF351",
        "Составь расписание INF351",
        "Кесте құр INF351",
        "I would prefer a free Friday",
        "Без пятницы",
        "Жұма бос",
    ],
)
def test_canvas_schedule_and_note_requests_reach_the_builder(message):
    response = assistant().chat(
        AssistantChatRequest(message=message, course_codes=["INF351"]), account=None
    )
    assert response.intent == "build_timetable"
    assert response.timetables is not None
    assert response.timetables.found
    assert response.eligible is None
    assert response.sections == []  # variants are proposals, not a silently selected plan
    assert "INF351" not in safe_request_text(message)


def test_note_constraints_merge_with_saved_preferences_and_reach_engine():
    response = assistant().chat(
        AssistantChatRequest(
            message="And without Tuesday, nothing before 10",
            course_codes=["INF351"],
            preferences=PreferencesRequest(required_free_days=["friday"], latest_end=time(18)),
        ),
        account=None,
    )
    assert response.preferences.required_free_days == ["friday", "tuesday"]
    assert response.preferences.earliest_start == time(10)
    assert response.preferences.latest_end == time(18)
    assert all(
        slot.weekday not in {"friday", "tuesday"}
        for option in response.timetables.timetables
        for section in option.sections
        for slot in section.slots
    )


def test_clearing_preference_does_not_leave_a_hidden_constraint():
    delta = preference_delta("Mornings are fine, all days are fine")
    assert delta.clear_earliest_start
    assert delta.clear_required_free_days
    response = assistant().chat(
        AssistantChatRequest(
            message="Mornings are fine, all days are fine",
            course_codes=["INF351"],
            preferences=PreferencesRequest(earliest_start=time(11), required_free_days=["friday"]),
        ),
        account=None,
    )
    assert response.preferences.earliest_start is None
    assert response.preferences.required_free_days == []


def test_impossible_schedule_is_grounded_in_the_engine_and_not_invented():
    response = assistant().chat(
        AssistantChatRequest(
            message="Build timetable",
            course_codes=["INF351"],
            preferences=PreferencesRequest(
                required_free_days=[
                    "monday",
                    "tuesday",
                    "wednesday",
                    "thursday",
                    "friday",
                    "saturday",
                ]
            ),
        ),
        account=None,
    )
    assert not response.timetables.found
    assert response.timetables.timetables == []
    assert response.timetables.unavailable_courses == ["INF351"]


def test_conflict_request_uses_selected_ids_and_preserves_academic_uncertainty():
    response = assistant().chat(
        AssistantChatRequest(
            message="Check draft conflicts",
            course_codes=["INF351", "INF372"],
            section_ids=["INF351-01N", "INF372-01N"],
        ),
        account=None,
    )
    assert response.intent == "check_draft"
    assert response.conflicts is not None
    assert response.eligible is None
    assert response.timetables is None


def test_no_context_or_invalid_context_does_not_invent_a_course():
    for request in (
        AssistantChatRequest(message="Build timetable"),
        AssistantChatRequest(message="Build timetable", course_codes=["ZZZ999"]),
        AssistantChatRequest(
            message="Check draft", course_codes=["INF351"], section_ids=["INF372-01N"]
        ),
    ):
        response = assistant().chat(request, account=None)
        assert response.status == "insufficient_data"
        assert response.timetables is None


def test_partial_schedule_data_prevents_a_confirmed_search():
    class MissingSchedule(FixtureRepository):
        def catalog(self):
            catalog = super().catalog()
            section = catalog.sections["INF351-01N"]
            return replace(
                catalog,
                sections={
                    **catalog.sections,
                    section.id: replace(section, slots=()),
                },
            )

    response = assistant(MissingSchedule()).chat(
        AssistantChatRequest(
            message="Build timetable INF351",
        ),
        account=None,
    )
    assert response.status == "insufficient_data"
    assert response.timetables is None


def test_model_dispatch_cannot_override_local_validated_course_codes():
    class BuildExtractor:
        def extract(self, message):
            return AssistantPlan(intent="build_timetable")

    response = assistant(extractor=BuildExtractor()).chat(
        AssistantChatRequest(
            message="Build schedule INF351; transcript CSS999",
            course_codes=["INF372"],
        ),
        account=None,
    )
    assert response.course_codes == ["INF372", "INF351"]
    assert all(
        section.course_code in {"INF351", "INF372"}
        for option in response.timetables.timetables
        for section in option.sections
    )
