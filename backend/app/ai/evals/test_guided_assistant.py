"""Guided intent, bounded tools, privacy and real deterministic previews without a live model."""

from types import SimpleNamespace

import pytest

from app.ai.orchestration.guided_assistant import GuidedAssistant
from app.ai.orchestration.openrouter import safe_request_text
from app.ai.schemas.assistant_plan import AssistantPlan
from app.ai.schemas.tools import ToolStatus
from app.ai.tools.guided import GuidedTools
from app.ai.tools.registry import ToolRegistry
from app.domain.models import Catalog, Course, Student
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.schemas.assistant_questions import AssistantQuestionAnswer
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


def service(repository=None, extractor=None):
    repository = repository or FixtureRepository()
    return AssistantService(repository, StudentResolver(CatalogService(repository)), extractor)


@pytest.mark.parametrize(
    "message", ["собери мне расп", "составь расписание", "Маған кесте құрастыр"]
)
def test_abbreviated_multilingual_request_survives_privacy_filter_and_offline_fallback(message):
    assert "build" in safe_request_text(message)
    assert "timetable" in safe_request_text(message)
    assert service()._offline_plan(message).intent == "build_timetable"


def test_provider_failure_still_asks_for_missing_schedule_input():
    class UnavailableProvider:
        def extract(self, message):
            raise RuntimeError("private transport details")

    result = service(extractor=UnavailableProvider()).guided_chat(
        AssistantChatRequest(message="собери мне расп"), account=None
    )
    assert result.question.stage == "courses"
    assert result.intent == "build_timetable"
    assert result.status == "ok"
    assert result.eligible is None
    assert "private" not in result.model_dump_json()
    assert "ask_question" in result.tools_called


@pytest.mark.parametrize("intent", ["build_timetable", "unsupported"])
def test_guided_turn_reuses_already_classified_intent(intent):
    class UnexpectedProvider:
        def extract(self, message):
            raise AssertionError("A classified turn must not ask the provider again")

    result = GuidedAssistant(service(extractor=UnexpectedProvider()), None).run(
        AssistantChatRequest(message="Help me plan"), plan=AssistantPlan(intent=intent)
    )
    assert result.question.stage == ("courses" if intent == "build_timetable" else "goal")
    assert result.eligible is None
    assert result.timetables is None


def test_unsupported_guided_message_uses_one_classification_and_stays_unsupported():
    class CountingProvider:
        calls = 0

        def extract(self, message):
            self.calls += 1
            return AssistantPlan(intent="unsupported" if self.calls == 1 else "list_courses")

    extractor = CountingProvider()
    assistant = service(extractor=extractor)
    previous = assistant.guided_chat(AssistantChatRequest(message=" "), account=None, start=True)
    result = GuidedAssistant(assistant, None).run(
        AssistantChatRequest(message="Tell me a joke"), previous=previous
    )
    assert extractor.calls == 1
    assert result.intent == "unsupported"
    assert result.question.stage == "goal"
    assert result.course_codes == []
    assert result.eligible is None


def test_guided_choice_does_not_classify_but_custom_goal_classifies_once():
    class CountingProvider:
        calls = 0

        def extract(self, message):
            self.calls += 1
            return AssistantPlan(intent="build_timetable")

    extractor = CountingProvider()
    assistant = service(extractor=extractor)
    request = AssistantChatRequest(message=" ")
    first = assistant.guided_chat(request, account=None, start=True)
    selected = assistant.guided_chat(
        request,
        account=None,
        previous=first,
        answer=AssistantQuestionAnswer(question_id=first.question.id, selected=["build_timetable"]),
    )
    assert selected.question.stage == "courses"
    assert extractor.calls == 0
    custom = assistant.guided_chat(
        request,
        account=None,
        previous=first,
        answer=AssistantQuestionAnswer(question_id=first.question.id, other="Help me plan"),
    )
    assert custom.question.stage == "courses"
    assert extractor.calls == 1


def test_initial_live_summary_is_small_private_and_does_not_fetch_section_data():
    class LiveRepository:
        def profile_catalog(self):
            return Catalog(
                courses={
                    code: Course(code, "Normalized title", 5)
                    for code in ("INF151", "INF451", "INF900")
                },
                prerequisites_known=False,
            )

        def default_student(self):
            return Student(
                "secret-real-student-id", "Information Systems", 3, None, study_plan=("INF451",)
            )

        def catalog(self):
            raise AssertionError("Greeting must not fetch sections for the entire transcript")

    assistant = service(LiveRepository())
    account = SimpleNamespace(auth_method="sdu", student_id="private-student-link")
    tools = GuidedTools(assistant, account)
    context = tools.get_student_context()
    assert context.status == ToolStatus.OK
    assert context.data == {
        "source": "sdu",
        "program": "Information Systems",
        "year": 3,
        "course_count": 3,
    }
    assert [row["code"] for row in tools.get_study_courses(scheduling=True).data["courses"]] == [
        "INF451"
    ]
    result = GuidedAssistant(assistant, account).run(
        AssistantChatRequest(message=" "), start=True, language="ru"
    )
    assert result.question.stage == "goal"
    assert "SDU" in result.reply
    assert "secret-real-student-id" not in result.model_dump_json()
    assert "private-student-link" not in result.model_dump_json()
    selected = GuidedAssistant(assistant, account).run(
        AssistantChatRequest(message="собери мне расп"), previous=result
    )
    assert [option.id for option in selected.question.options] == ["INF451"]
    assert selected.eligible is None


def test_question_tool_is_typed_and_rejects_duplicate_options_and_identity_arguments():
    registry = ToolRegistry()
    arguments = {
        "stage": "goal",
        "prompt": "What do you need?",
        "options": [{"id": "build_timetable", "title": "Build a timetable"}],
    }
    result = registry.call("ask_question", **arguments)
    assert result.status == ToolStatus.OK
    assert result.data["question"]["mode"] == "single"
    assert len(result.data["question"]["id"]) == 32
    assert (
        registry.call("ask_question", **arguments, student_id="forged").status
        == ToolStatus.VALIDATION_ERROR
    )
    arguments["options"] *= 2
    assert registry.call("ask_question", **arguments).status == ToolStatus.VALIDATION_ERROR


def test_model_turn_can_select_real_question_tool_without_inventing_schedule(fake_model):
    from app.ai.evals.harness import extraction, says, tool_call
    from app.ai.orchestration.assistant import Assistant
    from app.ai.schemas.intents import Intent

    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE),
        tool_call("ask_question", stage="courses", prompt="Which courses do you want?"),
        says("Which courses would you like to include?"),
    )
    turn = Assistant(fake_model).ask("Build me a schedule")
    assert turn.tools_called == ["ask_question"]
    assert turn.tool_results[0].status == ToolStatus.OK
    assert turn.tool_results[0].data["question"]["stage"] == "courses"
    assert not turn.claims_eligibility()


def test_no_timetable_or_eligibility_is_invented_before_answers_and_preferences_reuse():
    assistant = service()
    first = assistant.guided_chat(AssistantChatRequest(message="Build a timetable"), account=None)
    assert first.question.stage == "courses"
    assert first.timetables is None
    assert first.eligible is None
    second = assistant.guided_chat(
        AssistantChatRequest(message=" "),
        account=None,
        previous=first,
        answer=AssistantQuestionAnswer(question_id=first.question.id, selected=["INF351"]),
    )
    assert second.question.stage == "preferences"
    assert second.timetables is None
    third = assistant.guided_chat(
        AssistantChatRequest(message=" "),
        account=None,
        previous=second,
        answer=AssistantQuestionAnswer(question_id=second.question.id, selected=["after_10"]),
    )
    assert third.timetables.found
    assert all(
        section.course_code == "INF351"
        for row in third.timetables.timetables
        for section in row.sections
    )
    fourth = assistant.guided_chat(
        AssistantChatRequest(message="Friday free", preferences=third.preferences),
        account=None,
        previous=third,
    )
    assert fourth.preferences.earliest_start.hour == 10
    assert "friday" in fourth.preferences.preferred_free_days
    assert fourth.preferences.required_free_days == []


def test_prerequisites_missing_does_not_block_questions_or_claim_eligibility():
    from dataclasses import replace

    class UnknownRulesRepository(FixtureRepository):
        def catalog(self):
            return replace(super().catalog(), prerequisites_known=False)

    result = service(UnknownRulesRepository()).guided_chat(
        AssistantChatRequest(message="Build a timetable INF351"), account=None
    )
    assert result.status == "ok"
    assert result.question.stage == "preferences"
    assert result.eligible is None
    assert not result.reasons


def test_empty_current_study_plan_explains_recovery_instead_of_empty_required_question():
    from dataclasses import replace

    class EmptyPlanRepository(FixtureRepository):
        def default_student(self):
            return replace(super().default_student(), study_plan=())

    result = service(EmptyPlanRepository()).guided_chat(
        AssistantChatRequest(message="собери мне расп"), account=None
    )
    assert result.question.stage == "goal"
    assert result.question.options
    assert "текущей регистрации" in result.reply
    assert "SDU" in result.reply
    build = next(option for option in result.question.options if option.id == "build_timetable")
    assert build.disabled_reason
    assert any(not option.disabled_reason for option in result.question.options)


def test_incomplete_search_does_not_claim_proven_infeasibility():
    from app.schemas.assistant import AssistantChatResponse
    from app.schemas.timetable import BuildTimetableResponse

    assistant = service()
    assistant._schedule_response = lambda *args: AssistantChatResponse(
        intent="build_timetable",
        status="ok",
        reply="Search reached its limit.",
        timetables=BuildTimetableResponse(
            found=False, search_complete=False, search_limit_reached=True, combinations_examined=1
        ),
    )
    result = assistant.guided_chat(
        AssistantChatRequest(message="Build timetable INF351 after 10:00"), account=None
    )
    assert result.timetables.search_complete is False
    assert result.question.stage == "courses"
    assert "unknown" in result.reply
    assert "No timetable was found" not in result.reply


@pytest.mark.parametrize("language", ["ru", "kk"])
@pytest.mark.parametrize("goal", ["list_sections", "check_eligibility", "check_draft"])
def test_non_schedule_completed_results_use_conversation_language(language, goal):
    assistant = service()
    request = AssistantChatRequest(message=" ", course_codes=["INF351"], section_ids=["INF351-01N"])
    greeting = assistant.guided_chat(request, account=None, start=True, language=language)
    result = assistant.guided_chat(
        request,
        account=None,
        previous=greeting,
        answer=AssistantQuestionAnswer(question_id=greeting.question.id, selected=[goal]),
    )
    if result.question is not None:
        result = assistant.guided_chat(
            request,
            account=None,
            previous=result,
            answer=AssistantQuestionAnswer(question_id=result.question.id, selected=["INF351"]),
        )
    assert result.question is None
    assert result.flow.language == language
    assert result.flow.stage == "complete"
    assert any("А" <= char <= "я" for char in result.reply)


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("что ты умеешь?", "Я BYTAN — помощник"),
        ("кто ты?", "Регистрацию в портале SDU я не отправляю"),
        ("What can you do?", "I'm BYTAN, an assistant for SDU course registration"),
        ("what is a credit?", "I don't submit registration"),
    ],
)
def test_free_question_at_start_introduces_capabilities_and_asks_goal(message, expected):
    result = service().guided_chat(AssistantChatRequest(message=message), account=None)
    assert result.intent == "unsupported"
    assert expected in result.reply
    assert result.question.stage == "goal"
    assert result.timetables is None
    assert result.eligible is None


def test_free_question_mid_flow_keeps_pending_question_and_course_code_still_works():
    assistant = service()
    first = assistant.guided_chat(AssistantChatRequest(message="Build a timetable"), account=None)
    assert first.question.stage == "courses"
    about = assistant.guided_chat(
        AssistantChatRequest(message="что ты умеешь?"), account=None, previous=first
    )
    assert "Я BYTAN" in about.reply
    assert about.question.stage == "courses"
    assert about.flow.goal == "build_timetable"
    assert about.timetables is None
    unknown = assistant.guided_chat(
        AssistantChatRequest(message="XYZ999"), account=None, previous=about
    )
    assert "BYTAN" not in unknown.reply
    assert unknown.question.stage == "courses"
    typo = assistant.guided_chat(
        AssistantChatRequest(message="Calculus"), account=None, previous=about
    )
    assert "couldn't match" in typo.reply
    assert typo.question.stage == "courses"
    picked = assistant.guided_chat(
        AssistantChatRequest(message="INF351"), account=None, previous=about
    )
    assert picked.question.stage == "preferences"
    assert picked.flow.selected_course_codes == ["INF351"]
    again = assistant.guided_chat(
        AssistantChatRequest(message="what can you do?"), account=None, previous=picked
    )
    assert "I'm BYTAN" in again.reply
    assert "Tell me a start or finish time" in again.reply
    vague = assistant.guided_chat(
        AssistantChatRequest(message="no class on monday"), account=None, previous=picked
    )
    assert "Tell me a start or finish time" in vague.reply
    assert vague.question.stage == "preferences"
    assert again.question.stage == "preferences"
    assert again.timetables is None


def test_flow_language_follows_each_message():
    assistant = service()
    first = assistant.guided_chat(AssistantChatRequest(message="Собери расписание"), account=None)
    assert first.flow.language == "ru"
    codes = assistant.guided_chat(
        AssistantChatRequest(message="INF351"), account=None, previous=first
    )
    assert codes.flow.language == "ru"
    english = assistant.guided_chat(
        AssistantChatRequest(message="what can you do?"), account=None, previous=codes
    )
    assert english.flow.language == "en"
    kazakh = assistant.guided_chat(
        AssistantChatRequest(message="не істей аласың?"), account=None, previous=english
    )
    assert kazakh.flow.language == "kk"


@pytest.mark.parametrize(
    ("opening", "forbidden"),
    [
        ("Build a timetable", "apply"),
        ("Собери расписание", "примен"),
        ("Кесте құрастыр", "қолдан"),
    ],
)
def test_variant_preview_reply_is_view_only_in_every_language(opening, forbidden):
    assistant = service()
    first = assistant.guided_chat(AssistantChatRequest(message=opening), account=None)
    second = assistant.guided_chat(
        AssistantChatRequest(message=" "),
        account=None,
        previous=first,
        answer=AssistantQuestionAnswer(question_id=first.question.id, selected=["INF351"]),
    )
    third = assistant.guided_chat(
        AssistantChatRequest(message=" "),
        account=None,
        previous=second,
        answer=AssistantQuestionAnswer(question_id=second.question.id, selected=["after_10"]),
    )
    assert third.timetables.found
    assert forbidden not in third.reply.lower()
    assert third.flow.language == {"apply": "en", "примен": "ru", "қолдан": "kk"}[forbidden]
    assert "SDU" in third.reply
