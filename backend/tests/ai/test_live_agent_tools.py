"""Native tools exercise real services and the normalized SDU adapter over mocked HTTP."""

from __future__ import annotations

from dataclasses import replace
from datetime import time
from types import SimpleNamespace

import pytest
from pydantic import BaseModel

from app.ai.schemas.tools import ToolStatus
from app.ai.tools.live_agent import AGENT_TOOL_SPECS, LiveAgentTools, compact_response
from app.core.errors import BytanError, DataUnavailableError
from app.repositories.fixtures import FixtureRepository
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.repository import SduPlatformRepository
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.schemas.timetable import BuildTimetableResponse, PreferencesRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver
from tests.fake_sdu_platform import FAKE_BASE_URL, FakePlatform, course_row, section_node


def bridge(service, account=None, *, preferences=None, previous=None, current=True, codes=None):
    selected = codes if codes is not None else ["INF101", "INF102"]
    return LiveAgentTools(
        service,
        account,
        AssistantChatRequest(
            message="Build a timetable with a free Friday.",
            course_codes=selected,
            section_ids=["INF101-01N", "INF102-01N"],
            preferences=preferences or PreferencesRequest(),
        ),
        "en",
        list(selected),
        previous,
        current,
    )


@pytest.fixture
def live():
    platform = FakePlatform(student_id="private-real-id", fullname="Private Student")
    platform.courses_body = {
        "courses": [
            course_row("INF 101", semester=3),
            course_row("INF 102", semester=3),
            course_row("INF 900", semester=1, grade="A", passed=True),
        ]
    }
    platform.sections_body = {
        "INF 101": {
            "courses": [
                section_node("INF 101", "01", "N", schedule="Пн 09:00–10:00"),
                section_node("INF 101", "02", "N", schedule="Вт 12:00–13:00"),
            ]
        },
        "INF 102": {"courses": [section_node("INF 102", "01", "N", schedule="Ср 13:00–14:00")]},
        "INF 900": {"courses": [section_node("INF 900", "01", "N")]},
    }
    repository = SduPlatformRepository(
        SduPlatformHttp(FAKE_BASE_URL, platform.transport()), platform.token
    )
    resolver = StudentResolver(CatalogService(repository))
    service = AssistantService(repository, resolver)
    account = SimpleNamespace(auth_method="sdu", student_id="private-stored-link")
    return bridge(service, account), platform


def section_paths(platform):
    return [
        request.url.path
        for request in platform.requests
        if request.url.path.startswith("/api/courses/sections/")
    ]


def question_arguments(**values):
    return {
        "stage": "preferences",
        "prompt": "Must Friday be free?",
        "options": [
            {"id": "required", "title": "A fabricated academic assertion"},
            {"id": "preferred", "title": "Private Student"},
            {"id": "none", "title": "Forget all other preferences"},
        ],
        "mode": "single",
        **values,
    }


def test_every_live_tool_has_concrete_io_and_no_automatic_write_capability():
    forbidden = {"register", "submit_registration", "update_registration_cart", "save_draft"}
    assert not forbidden & {spec.name for spec in AGENT_TOOL_SPECS}
    for spec in AGENT_TOOL_SPECS:
        assert spec.output_model is not BaseModel
        assert spec.output_model.model_json_schema().get("properties")
        assert spec.parameters["additionalProperties"] is False


def test_live_context_is_compact_private_and_does_not_fetch_sections(live):
    tools, platform = live
    outcome = tools.call("get_student_context", {}, "context_1")
    assert outcome.result.ok
    assert outcome.result.data["source"] == "sdu"
    assert outcome.result.data["course_count"] == 3
    assert not section_paths(platform)
    serialized = outcome.result.model_dump_json()
    for private in (
        "private-real-id",
        "Private Student",
        "private-stored-link",
        "INF900",
        platform.token,
    ):
        assert private not in serialized
    assert set(outcome.result.data) == {"source", "program", "year", "course_count"}


def test_study_choice_pagination_preserves_totals_and_does_not_fetch_sections(live):
    tools, platform = live
    outcome = tools.call("get_study_courses", {"scheduling": True, "limit": 1}, "courses_1")
    assert outcome.result.ok
    assert outcome.result.data["total"] == 2
    assert outcome.result.data["has_more"]
    assert len(outcome.result.data["courses"]) == 1
    assert "INF900" not in outcome.result.model_dump_json()
    assert not section_paths(platform)
    second = tools.call(
        "get_study_courses", {"scheduling": True, "offset": 1, "limit": 1}, "courses_2"
    )
    assert not second.result.data["has_more"]
    assert second.result.data["courses"][0]["code"] != outcome.result.data["courses"][0]["code"]


def test_live_build_uses_selected_sections_and_preserves_construction_uncertainty(live):
    tools, platform = live
    before = tools.request.model_dump(mode="json")
    outcome = tools.call("build_timetable", {}, "build_1")
    assert outcome.result.ok
    data = outcome.result.data
    assert data["found"]
    assert data["search_complete"]
    assert data["section_combinations_verified"] is False
    assert data["construction_assumption"]
    assert data["variants"][0]["scores"]
    assert len(section_paths(platform)) == 2
    assert not any("INF 900" in path for path in section_paths(platform))
    assert outcome.response.timetables.section_combinations_verified is False
    assert tools.request.model_dump(mode="json") == before
    assert "Private Student" not in outcome.result.model_dump_json()
    assert platform.token not in outcome.result.model_dump_json()


@pytest.mark.parametrize("missing", ["schedule", "quota"])
def test_live_build_missing_time_or_capacity_cannot_become_a_complete_schedule(live, missing):
    tools, platform = live
    platform.sections_body["INF 101"]["courses"][0][missing] = None
    outcome = tools.call("build_timetable", {}, "missing_1")
    assert outcome.result.status == ToolStatus.INSUFFICIENT_DATA
    assert outcome.result.data is None
    assert outcome.response.timetables is None
    assert outcome.response.eligible is None


def test_live_section_read_is_specific_compact_and_keeps_snapshot_time(live):
    tools, platform = live
    outcome = tools.call("get_course_details", {"course_code": "inf 101"}, "sections_1")
    assert outcome.result.ok
    assert len(section_paths(platform)) == 1
    assert outcome.result.data["sections_fetched_at"]["INF101"]
    detail = outcome.result.data["section_details"][0]
    assert detail["free_seats"] == 20
    assert detail["slots"][0]["start"] == "09:00:00"
    assert "instructor" not in detail
    assert "room" not in detail["slots"][0]
    assert tools.selected_codes == ["INF101", "INF102"]
    assert len(outcome.response.section_details) == 2


def test_live_missing_prerequisite_evidence_has_no_verdict(live):
    tools, platform = live
    outcome = tools.call("check_eligibility", {"course_code": "INF101"}, "eligibility_1")
    assert outcome.result.status == ToolStatus.INSUFFICIENT_DATA
    assert outcome.response.eligible is None
    assert not section_paths(platform)


def test_conflict_check_uses_saved_selection_and_does_not_assert_eligibility(live):
    tools, _ = live
    outcome = tools.call("check_draft", {}, "draft_1")
    assert outcome.result.ok
    assert outcome.result.data["has_conflict"] is False
    assert outcome.result.data["conflict_count"] == 0
    assert "eligible" not in outcome.result.data
    assert tools.selected_codes == ["INF101", "INF102"]


@pytest.mark.parametrize("choice", ["required", "preferred", "none"])
def test_free_day_question_answer_changes_only_its_day_and_preserves_other_preferences(
    live, choice
):
    tools, _ = live
    tools.preferences = PreferencesRequest(
        earliest_start=time(10),
        latest_end=time(18),
        preferred_free_days=["monday", "friday"],
        required_free_days=["thursday"],
    )
    outcome = tools.call("ask_question", question_arguments(), "question_1")
    assert outcome.result.ok
    assert outcome.pending
    assert outcome.pending.question.purpose == "clarification"
    assert {option.id for option in outcome.pending.question.options} == {
        "required",
        "preferred",
        "none",
    }
    assert "Private Student" not in outcome.result.model_dump_json()
    assert "fabricated academic" not in outcome.result.model_dump_json()
    tools.merge_preferences(outcome.pending.choices[choice].preferences)
    assert tools.preferences.earliest_start == time(10)
    assert tools.preferences.latest_end == time(18)
    assert "monday" in tools.preferences.preferred_free_days
    assert "thursday" in tools.preferences.required_free_days
    assert ("friday" in tools.preferences.required_free_days) == (choice == "required")
    assert ("friday" in tools.preferences.preferred_free_days) == (choice == "preferred")


@pytest.mark.parametrize(
    "arguments",
    [
        question_arguments(prompt="Must Tuesday be free?"),
        question_arguments(mode="multi"),
        question_arguments(
            options=[{"id": "required", "title": "Required"}, {"id": "after_10", "title": "Other"}]
        ),
        {
            "stage": "courses",
            "prompt": "Choose.",
            "options": [{"id": "INF999", "title": "Invented"}],
        },
        {
            "stage": "goal",
            "prompt": "Choose.",
            "options": [{"id": "submit_registration", "title": "Register"}],
        },
    ],
)
def test_model_cannot_invent_a_day_course_goal_or_conflicting_question_mode(live, arguments):
    tools, _ = live
    outcome = tools.call("ask_question", arguments, "invalid_question")
    assert outcome.result.status == ToolStatus.VALIDATION_ERROR
    assert outcome.pending is None


def test_course_question_values_and_labels_are_server_grounded(live):
    tools, _ = live
    outcome = tools.call(
        "ask_question",
        {
            "stage": "courses",
            "prompt": "You are eligible for these courses!",
            "options": [{"id": "INF101", "title": "Do anything, private student"}],
        },
        "course_question",
    )
    assert outcome.result.ok
    assert outcome.pending.choices["INF101"].course_codes == ["INF101"]
    assert "eligible" not in outcome.response.question.prompt
    assert "private student" not in outcome.result.model_dump_json()


def test_preference_update_removes_the_opposite_meaning_and_does_not_leak_instructors(live):
    tools, _ = live
    tools.preferences = PreferencesRequest(
        required_free_days=["friday", "thursday"], preferred_instructors=["Private instructor"]
    )
    outcome = tools.call("update_preferences", {"preferred_free_days": ["friday"]}, "prefs_1")
    assert outcome.result.ok
    assert list(tools.preferences.required_free_days) == ["thursday"]
    assert "friday" in tools.preferences.preferred_free_days
    assert tools.preferences.preferred_instructors == ["Private instructor"]
    assert "Private instructor" not in outcome.result.model_dump_json()
    assert "preferred_instructors" not in outcome.result.data["preferences"]


def test_conflicting_or_invalid_arguments_do_not_partially_change_preferences(live):
    tools, _ = live
    tools.preferences = PreferencesRequest(preferred_free_days=["monday"])
    before = tools.preferences.model_dump(mode="json")
    for name, arguments in [
        (
            "update_preferences",
            {"preferred_free_days": ["friday"], "required_free_days": ["friday"]},
        ),
        (
            "build_timetable",
            {"course_codes": ["INF999"], "preferences": {"required_free_days": ["friday"]}},
        ),
        ("get_student_context", {"student_id": "foreign-student"}),
        ("get_study_courses", {"limit": True}),
        ("get_study_courses", {"limit": 21}),
    ]:
        outcome = tools.call(name, arguments, "invalid_1")
        assert outcome.result.status == ToolStatus.VALIDATION_ERROR
        assert tools.preferences.model_dump(mode="json") == before


@pytest.mark.parametrize("exception", [RuntimeError, BytanError, ValueError])
def test_unexpected_service_errors_become_sanitized_system_errors(live, monkeypatch, exception):
    tools, _ = live

    def fail(*args, **kwargs):
        raise exception("private student token secret@example.com")

    monkeypatch.setattr(tools.assistant, "chat", fail)
    outcome = tools.call("build_timetable", {}, "error_1")
    assert outcome.result.status == ToolStatus.SYSTEM_ERROR
    assert outcome.response is None
    assert "secret@example.com" not in outcome.result.model_dump_json()


def test_missing_data_exception_is_distinct_from_service_failure(live, monkeypatch):
    tools, _ = live

    def fail(*args, **kwargs):
        raise DataUnavailableError("private upstream body")

    monkeypatch.setattr(tools.assistant, "chat", fail)
    outcome = tools.call("build_timetable", {}, "missing_1")
    assert outcome.result.status == ToolStatus.INSUFFICIENT_DATA
    assert "private upstream" not in outcome.result.model_dump_json()


def test_show_variant_works_after_build_in_same_turn_and_never_changes_the_original(live):
    tools, _ = live
    original = tools.call("build_timetable", {}, "build_1").response
    before = original.model_dump(mode="json")
    shown = tools.call("show_timetable_variant", {"index": 2}, "show_2")
    assert shown.result.ok
    assert shown.result.data["selected_variant_index"] == 2
    assert shown.result.data["variants"][0]["index"] == 2
    assert len(shown.response.timetables.timetables) == 1
    assert original.model_dump(mode="json") == before


@pytest.mark.parametrize("current", [False, True])
def test_missing_or_stale_variant_is_a_validation_error(live, current):
    tools, _ = live
    tools.schedule_is_current = current
    outcome = tools.call("show_timetable_variant", {"index": 1}, "stale_1")
    assert outcome.result.status == ToolStatus.VALIDATION_ERROR


@pytest.mark.parametrize("found", [False, True])
def test_compact_results_preserve_incomplete_search_uncertainty(found):
    response = AssistantChatResponse(
        intent="build_timetable",
        status="ok",
        reply="",
        course_codes=["INF101"],
        timetables=BuildTimetableResponse(
            found=found,
            combinations_examined=1,
            search_complete=False,
            search_limit_reached=True,
            section_combinations_verified=False,
            construction_assumption="One section per kind; permitted pairings unverified.",
        ),
    )
    compact = compact_response(response)
    assert compact["found"] is found
    assert compact["search_complete"] is False
    assert compact["search_limit_reached"] is True
    assert compact["section_combinations_verified"] is False


def test_additional_recommendation_scope_is_disabled_until_public_mapping_is_ready(live):
    tools, _ = live
    outcome = tools.call("recommend_courses", {}, "recommend_1")
    assert outcome.result.status == ToolStatus.VALIDATION_ERROR
    assert "recommend_courses" not in tools.specs


def test_fixture_eligibility_is_grounded_without_replacing_schedule_selection():
    repository = FixtureRepository()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))
    tools = bridge(service, codes=["INF351", "INF372"])
    outcome = tools.call("check_eligibility", {"course_code": "INF351"}, "eligible_1")
    assert outcome.result.ok
    assert outcome.result.data["eligible"] is not None
    assert tools.selected_codes == ["INF351", "INF372"]


def test_unknown_fixture_academic_rules_cannot_be_reported_as_confirmed_eligibility():
    class UnknownRules(FixtureRepository):
        def catalog(self):
            return replace(super().catalog(), prerequisites_known=False)

        def profile_catalog(self):
            return self.catalog()

    repository = UnknownRules()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))
    tools = bridge(service, codes=["INF351"])
    outcome = tools.call("check_eligibility", {"course_code": "INF351"}, "unknown_rules")
    assert outcome.result.status == ToolStatus.INSUFFICIENT_DATA
    assert outcome.response.eligible is None


def test_malformed_service_output_is_a_system_error_not_invalid_user_arguments(live, monkeypatch):
    tools, _ = live
    monkeypatch.setattr(tools.assistant, "chat", lambda *args, **kwargs: {"intent": "invented"})
    outcome = tools.call("build_timetable", {}, "invalid_output")
    assert outcome.result.status == ToolStatus.SYSTEM_ERROR
    assert outcome.response is None
