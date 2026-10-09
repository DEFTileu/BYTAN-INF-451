"""Explicit browser actions run deterministic services without model classification."""

import pytest

from app.ai.evals.test_guided_assistant import service
from app.ai.schemas.assistant_plan import AssistantPlan
from app.schemas.assistant import AssistantChatRequest
from app.schemas.assistant_questions import AssistantQuestionAnswer
from app.schemas.timetable import PreferencesRequest

TOOLS = (
    "list_courses",
    "list_sections",
    "check_eligibility",
    "build_timetable",
    "check_draft",
)


class UnexpectedProvider:
    def extract(self, message):
        raise AssertionError("An explicit tool choice must not call the model")


class UnavailableProvider:
    def extract(self, message):
        raise RuntimeError("private provider transport details")


@pytest.mark.parametrize("tool", TOOLS)
def test_explicit_tool_overrides_pending_question_and_preserves_backend_result(tool):
    assistant = service(extractor=UnexpectedProvider())
    request = AssistantChatRequest(
        message=" ",
        course_codes=["INF351"],
        section_ids=["INF351-01N"],
        preferences=PreferencesRequest(earliest_start="10:00"),
    )
    previous = assistant.guided_chat(request, account=None, navigation="change_preferences")
    assert previous.question.stage == "preferences"

    result = assistant.guided_chat(request, account=None, previous=previous, tool=tool)

    assert result.intent == tool
    assert result.status == "ok"
    assert tool in result.tools_called
    expected = assistant.chat(
        request, account=None, target_codes=request.course_codes, plan=AssistantPlan(intent=tool)
    )
    for field in ("course_codes", "sections", "eligible", "reasons", "timetables", "conflicts"):
        assert getattr(result, field) == getattr(expected, field)
    if tool == "list_courses":
        assert result.question.stage == "goal"
        assert result.tools_called == ["get_student_context", "list_courses", "ask_question"]
        assert "demo catalog" in result.reply
    else:
        assert result.question is None
        assert result.flow.stage == "complete"
    if tool == "build_timetable":
        assert result.preferences.earliest_start.hour == 10


@pytest.mark.parametrize("tool", TOOLS[1:])
def test_explicit_tool_collects_missing_input_without_inventing_a_result(tool):
    result = service(extractor=UnexpectedProvider()).guided_chat(
        AssistantChatRequest(message=" "), account=None, tool=tool
    )
    assert result.question.stage == "courses"
    assert tool not in result.tools_called
    assert result.eligible is None
    assert result.timetables is None
    assert result.conflicts is None
    assert not result.section_details


@pytest.mark.parametrize(
    "message,tool",
    [
        ("List courses", "list_courses"),
        ("Show sections INF351", "list_sections"),
        ("Can I take INF351", "check_eligibility"),
        ("Build timetable INF351", "build_timetable"),
        ("Check draft conflicts", "check_draft"),
    ],
)
def test_freeform_provider_outage_uses_the_same_backend_tool(message, tool):
    result = service(extractor=UnavailableProvider()).chat(
        AssistantChatRequest(message=message, course_codes=["INF351"], section_ids=["INF351-01N"]),
        account=None,
    )
    assert result.intent == tool
    assert result.status == "ok"
    assert result.tools_called == [tool]
    assert "private provider" not in result.model_dump_json()


def test_unsupported_provider_outage_does_not_invent_a_tool_or_academic_verdict():
    result = service(extractor=UnavailableProvider()).chat(
        AssistantChatRequest(message="Tell me a joke"), account=None
    )
    assert result.status == "insufficient_data"
    assert result.intent == "unsupported"
    assert not result.tools_called
    assert result.eligible is None
    assert result.timetables is None


def test_missing_meeting_times_stay_insufficient_data_through_explicit_build():
    from dataclasses import replace

    from app.repositories.fixtures import FixtureRepository

    class MissingTimesRepository(FixtureRepository):
        def catalog(self):
            catalog = super().catalog()
            return replace(
                catalog,
                sections={
                    key: replace(section, slots=()) for key, section in catalog.sections.items()
                },
            )

    result = service(MissingTimesRepository(), UnexpectedProvider()).guided_chat(
        AssistantChatRequest(message=" ", course_codes=["INF351"]),
        account=None,
        tool="build_timetable",
    )
    assert result.status == "insufficient_data"
    assert "build_timetable" in result.tools_called
    assert result.timetables is None
    assert result.eligible is None
    assert result.question.stage == "courses"


@pytest.mark.parametrize("tool", ["list_sections", "check_eligibility", "build_timetable"])
@pytest.mark.parametrize("draft_changed", [False, True])
def test_latest_guided_selection_wins_until_the_saved_draft_changes(tool, draft_changed):
    assistant = service(extractor=UnexpectedProvider())
    request = AssistantChatRequest(message=" ", course_codes=["INF271"])
    question = assistant.guided_chat(request, account=None, navigation="change_courses")
    selected = assistant.guided_chat(
        request,
        account=None,
        previous=question,
        answer=AssistantQuestionAnswer(question_id=question.question.id, selected=["INF351"]),
    )
    assert selected.flow.selected_course_codes == ["INF351"]
    if draft_changed:
        request = request.model_copy(update={"course_codes": ["MAT271"]})
    result = assistant.guided_chat(
        request,
        account=None,
        previous=selected,
        target_codes=["INF372"],
        tool=tool,
    )
    expected_codes = ["MAT271"] if draft_changed else ["INF351"]
    assert result.course_codes == expected_codes
    assert result.flow.selected_course_codes == expected_codes
    assert tool in result.tools_called


@pytest.mark.parametrize("tool", ["list_sections", "check_eligibility"])
def test_reference_tools_use_explicit_target_when_older_turn_has_no_guided_state(tool):
    assistant = service(extractor=UnexpectedProvider())
    request = AssistantChatRequest(message=" ", course_codes=["INF271"])
    previous = assistant.chat(
        request,
        account=None,
        plan=AssistantPlan(intent="list_sections"),
        target_codes=["INF351"],
    )
    assert previous.flow is None
    result = assistant.guided_chat(
        request, account=None, previous=previous, target_codes=["INF351"], tool=tool
    )
    assert result.course_codes == ["INF351"]
    assert result.flow.selected_course_codes == ["INF351"]
