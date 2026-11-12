"""Offline native web-agent scenarios using the real fixture service bridge."""

import json

import pytest

from app.ai.orchestration.agent import NativeAgent
from app.ai.orchestration.agent_context import safe_agent_text
from app.ai.orchestration.provider import ModelResponse, ProviderError, ScriptedProvider
from app.ai.schemas.agent_state import AgentResultReference
from app.core.errors import ConflictError
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.schemas.assistant_questions import AssistantQuestionAnswer
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


def tool(name, arguments=None, call_id="call_1"):
    return ModelResponse(tool_name=name, tool_arguments=arguments or {}, tool_call_id=call_id)


def service(provider):
    repository = FixtureRepository()
    return AssistantService(
        repository, StudentResolver(CatalogService(repository)), agent_provider=provider
    )


def run(provider, message="Build INF271 timetable", **changes):
    params = dict(
        account=None,
        previous=None,
        state=None,
        answer=None,
        language="ru",
        target_codes=[],
        turn_id="a" * 32,
        draft_revision=1,
        referenced_result=None,
    )
    params.update(changes)
    request = params.pop("request", AssistantChatRequest(message=message, course_codes=["INF271"]))
    return NativeAgent(service(provider), provider).run(request, **params)


def ask(call_id="ask_1"):
    return tool(
        "ask_question",
        {
            "stage": "preferences",
            "prompt": "Must Friday be free?",
            "allow_other": False,
            "options": [
                {"id": "required", "title": "Required"},
                {"id": "preferred", "title": "Preferred"},
            ],
        },
        call_id,
    )


def test_native_builder_returns_service_facts_not_model_academic_claims():
    provider = ScriptedProvider(
        [tool("build_timetable"), ModelResponse(text="Все курсы доступны и регистрация выполнена.")]
    )
    outcome = run(provider)
    expected = service(ScriptedProvider()).chat(
        AssistantChatRequest(message="Build timetable", course_codes=["INF271"]), account=None
    )
    assert outcome.response.timetables == expected.timetables
    assert "регистрация выполнена" not in outcome.response.reply
    assert len(provider.calls) == 2
    assert provider.calls[1].tools == provider.calls[0].tools
    messages = provider.calls[1].messages
    assert messages[-2]["tool_calls"][0]["id"] == "call_1"
    assert messages[-1]["tool_call_id"] == "call_1"
    assert outcome.state.result_references == [
        AgentResultReference(turn_id="a" * 32, draft_revision=1)
    ]


@pytest.mark.parametrize("text_answer", [False, True])
def test_friday_pause_and_button_or_russian_text_resume_use_same_native_id(text_answer):
    provider = ScriptedProvider([ask()])
    paused = run(provider, "Build INF271 timetable with free Friday")
    assert len(provider.calls) == 1
    assert paused.state.phase == "waiting_for_answer"
    assert paused.response.question.purpose == "clarification"
    answer = (
        None
        if text_answer
        else AssistantQuestionAnswer(question_id=paused.response.question.id, selected=["required"])
    )
    resumed = ScriptedProvider(
        [tool("build_timetable", call_id="build_2"), ModelResponse(text="Done")]
    )
    outcome = run(
        resumed,
        "обязательно" if text_answer else " ",
        previous=paused.response,
        state=paused.state,
        answer=answer,
        turn_id="b" * 32,
    )
    assert outcome.state.phase == "ready"
    assert outcome.state.pending_question is None
    assert [v.value for v in outcome.response.preferences.required_free_days] == ["friday"]
    messages = resumed.calls[0].messages
    assert messages[1]["tool_calls"][0]["id"] == "ask_1"
    assert messages[2]["tool_call_id"] == "ask_1"
    assert json.loads(messages[2]["content"])["outcome"] == "answered"


def test_explicit_required_day_builds_without_question():
    provider = ScriptedProvider(
        [
            tool("build_timetable", {"preferences": {"required_free_days": ["friday"]}}),
            ModelResponse(text="Done"),
        ]
    )
    outcome = run(provider, "Friday must be free; build INF271 timetable")
    assert outcome.response.question is None
    assert outcome.response.tools_called == ["build_timetable"]
    assert [v.value for v in outcome.response.preferences.required_free_days] == ["friday"]


def test_ambiguous_answer_does_not_guess_or_retain_a_processing_model_call():
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider()
    outcome = run(provider, "да", previous=paused.response, state=paused.state)
    assert outcome.response.question.id == paused.response.question.id
    assert outcome.state.phase == "waiting_for_answer"
    assert not provider.calls
    assert not outcome.response.preferences.required_free_days


def resume_outcomes(message):
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider([ModelResponse(text="Done")])
    outcome = run(provider, message, previous=paused.response, state=paused.state)
    return outcome, [
        json.loads(m["content"])["outcome"]
        for call in provider.calls
        for m in call.messages
        if m["role"] == "tool"
    ]


# Each of these hits a keyword family in the classifier (also on main) yet only answers the
# pending question; none names a course or asks for something.
@pytest.mark.parametrize(
    "message",
    [
        "Любая группа подойдёт",
        "Мне всё равно какая группа",
        "Any section works for me",
        "Any seats are fine",
        "No conflicts please",
        "I don't mind which section",
    ],
)
def test_free_text_answer_with_a_keyword_family_does_not_supersede_the_pending_question(message):
    assert service(ScriptedProvider())._offline_plan(message).intent != "unsupported"
    outcome, resumed = resume_outcomes(message)
    assert "superseded" not in resumed
    assert outcome.response.intent not in {"list_sections", "check_draft"}


@pytest.mark.parametrize(
    "message",
    [
        "Are there any conflicts?",
        "Конфликты есть?",
        "Сколько мест осталось?",
        "Seats left?",
        "How many seats are left?",
        "Make it without conflicts",
        "Show seats INF271",
        "Which sections have seats",
    ],
)
def test_new_request_in_question_form_still_supersedes_the_pending_question(message):
    _, resumed = resume_outcomes(message)
    assert resumed == ["superseded"]


@pytest.mark.parametrize(
    "message",
    ["Show seats for INF271 and check conflicts", "Покажи места INF271 и проверь конфликты"],
)
def test_two_requests_in_one_message_are_not_resolved_to_the_first_family(message):
    assert service(ScriptedProvider())._offline_plan(message).intent == "unsupported"
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider([ModelResponse(text="Done")])
    outcome = run(provider, message, previous=paused.response, state=paused.state)
    assert outcome.response.intent not in {"list_sections", "check_draft"}
    assert not [
        m for call in provider.calls for m in call.messages if "superseded" in str(m.get("content"))
    ]
    first = run(ScriptedProvider([ModelResponse(text="Done")]), message)
    assert first.response.tools_called == []
    assert first.response.intent == "unsupported"


@pytest.mark.parametrize("message", ["отмени", "Cancel", "передумал"])
def test_cancel_discards_pending_task_without_model_or_draft_mutation(message):
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider()
    outcome = run(provider, message, previous=paused.response, state=paused.state)
    assert outcome.response.question is None
    assert outcome.state.pending_question is None
    assert not provider.calls


def test_new_read_intent_supersedes_pending_call_and_preserves_preferences():
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider(
        [tool("get_course_details", {"course_code": "INF271"}), ModelResponse(text="Done")]
    )
    outcome = run(provider, "Покажи секции INF271", previous=paused.response, state=paused.state)
    assert outcome.response.intent == "list_sections"
    assert outcome.state.pending_question is None
    assert json.loads(provider.calls[0].messages[2]["content"])["outcome"] == "superseded"


def test_second_variant_preserves_original_order_and_rejects_stale_reference():
    initial = run(ScriptedProvider([tool("build_timetable"), ModelResponse(text="Done")]))
    assert len(initial.response.timetables.timetables) >= 2
    provider = ScriptedProvider(
        [tool("show_timetable_variant", {"index": 2}), ModelResponse(text="Done")]
    )
    shown = run(
        provider,
        "покажи второй вариант",
        state=initial.state,
        previous=initial.response,
        referenced_result=initial.response,
    )
    assert shown.response.timetables.timetables == [initial.response.timetables.timetables[1]]
    assert shown.state.result_references == initial.state.result_references
    stale = run(
        ScriptedProvider(
            [
                tool("show_timetable_variant", {"index": 2}),
                tool("show_timetable_variant", {"index": 2}, "retry"),
            ]
        ),
        state=initial.state,
        referenced_result=initial.response,
        draft_revision=2,
    )
    assert stale.response.timetables is None
    assert stale.response.status == "insufficient_data"


def test_changed_draft_cannot_consume_pending_text_answer():
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider()
    with pytest.raises(ConflictError):
        run(provider, "обязательно", state=paused.state, previous=paused.response, draft_revision=2)
    assert not provider.calls


def test_unknown_tool_gets_only_one_repair_and_never_dispatches():
    provider = ScriptedProvider(
        [tool("register_student"), tool("register_student", call_id="again")]
    )
    outcome = run(provider)
    assert outcome.response.status == "insufficient_data"
    assert len(provider.calls) == 2
    assert outcome.response.timetables is None


def test_invalid_arguments_can_be_repaired_once():
    provider = ScriptedProvider(
        [
            tool("build_timetable", {"course_codes": ["UNKNOWN999"]}),
            tool("build_timetable", {"course_codes": ["INF271"]}, "correct"),
            ModelResponse(text="Done"),
        ]
    )
    outcome = run(provider)
    assert outcome.response.timetables is not None
    assert len(provider.calls) == 3


def test_no_progress_and_total_tool_budget_stop_uncontrolled_loop():
    provider = ScriptedProvider(
        [tool("get_student_context"), tool("get_student_context", call_id="repeat")]
    )
    outcome = run(provider)
    assert outcome.response.status == "insufficient_data"
    assert len(outcome.response.tools_called) == 1
    provider = ScriptedProvider(
        [tool("get_study_courses", {"offset": i}, str(i)) for i in range(5)]
    )
    outcome = run(provider)
    assert len(provider.calls) == 5
    assert len(outcome.response.tools_called) == 4


def test_provider_failure_has_safe_recovery_with_no_fabricated_answer():
    class Failed:
        def complete(self, call):
            raise ProviderError("timeout")

    outcome = run(Failed())
    assert outcome.response.status == "insufficient_data"
    assert outcome.response.timetables is None
    assert "Retry" in outcome.response.reply


@pytest.mark.parametrize(
    "message",
    [
        "Replace only the practice and pin all other meetings",
        "Hard cutoff before 10:00",
        "Зафиксируй занятия",
    ],
)
def test_unsupported_solver_semantics_do_not_call_provider(message):
    provider = ScriptedProvider()
    outcome = run(provider, message)
    assert outcome.response.status == "insufficient_data"
    assert not provider.calls


def test_private_tail_removed_but_reference_and_course_meaning_retained():
    text = safe_agent_text(
        "Покажи второй вариант INF 271; my name PrivateName email private@example.com "
        "transcript INF451 5 password hidden",
        ["INF271", "INF451"],
    )
    assert text == "покажи второй вариант INF271"
    provider = ScriptedProvider([tool("build_timetable"), ModelResponse(text="Done")])
    run(
        provider,
        "Build INF 271 timetable; student id 999999 password SuperSecret transcript INF451",
    )
    outbound = json.dumps([c.messages for c in provider.calls], ensure_ascii=False)
    for secret in ["999999", "SuperSecret", "INF451", "transcript", "student id"]:
        assert secret not in outbound


def test_cancel_with_new_read_task_executes_switch_instead_of_discarding_it():
    paused = run(ScriptedProvider([ask()]), "Build with free Friday")
    provider = ScriptedProvider(
        [
            tool("get_course_details", {"course_code": "INF271"}),
            ModelResponse(text="Done"),
        ]
    )
    outcome = run(
        provider, "отмени и покажи секции INF271", state=paused.state, previous=paused.response
    )
    assert outcome.response.intent == "list_sections"
    assert outcome.state.pending_question is None
    assert json.loads(provider.calls[0].messages[2]["content"])["outcome"] == "superseded"


def test_read_target_stays_separate_from_schedule_selection():
    provider = ScriptedProvider(
        [
            tool("check_eligibility", {"course_code": "INF451"}),
            ModelResponse(text="Done"),
        ]
    )
    outcome = run(provider, "А пререквизиты?", target_codes=["INF451"])
    context = json.loads(provider.calls[0].messages[-1]["content"])
    assert context["read_target_course_codes"] == ["INF451"]
    assert context["selected_course_codes"] == ["INF271"]
    assert outcome.state.selected_course_codes == ["INF271"]


def test_build_snapshot_survives_later_read_and_same_turn_variant_focus():
    provider = ScriptedProvider(
        [
            tool("build_timetable"),
            tool("show_timetable_variant", {"index": 2}, "focus"),
            tool("get_course_details", {"course_code": "INF451"}, "details"),
            ModelResponse(text="Done"),
        ]
    )
    outcome = run(provider)
    assert outcome.response.intent == "list_sections"
    assert outcome.response.timetables is None
    assert len(outcome.schedule_result.timetables.timetables) >= 2
    assert outcome.state.result_references[-1].turn_id == "a" * 32


@pytest.mark.parametrize(
    ("message", "client", "expected"),
    [
        ("Build with free Friday", "ru", "en"),
        ("Собери с свободной пятницей", "en", "ru"),
        ("Жұманы бос қалдыр", "en", "kk"),
        ("INF271", "kk", "kk"),
    ],
)
def test_native_language_follows_the_message(message, client, expected):
    outcome = run(ScriptedProvider([ask(), ModelResponse(text="Done")]), message, language=client)
    assert outcome.response.language == expected
    assert outcome.response.flow is None


def test_preference_change_cannot_relabel_old_timetable_as_current():
    initial = run(ScriptedProvider([tool("build_timetable"), ModelResponse(text="Done")]))
    provider = ScriptedProvider(
        [
            tool("update_preferences", {"required_free_days": ["friday"]}),
            tool("show_timetable_variant", {"index": 2}, "old"),
            tool("show_timetable_variant", {"index": 2}, "repeat"),
        ]
    )
    outcome = run(
        provider,
        "Friday must be free, show second variant",
        state=initial.state,
        referenced_result=initial.response,
    )
    assert outcome.response.timetables is None
    assert outcome.response.status == "insufficient_data"


def test_preference_update_after_build_cannot_make_old_variants_applyable():
    outcome = run(
        ScriptedProvider(
            [
                tool("build_timetable"),
                tool("update_preferences", {"required_free_days": ["monday"]}, "prefs"),
                ModelResponse(text="Done"),
            ]
        )
    )
    assert outcome.response.timetables is None
    assert outcome.response.status == "insufficient_data"
    assert [v.value for v in outcome.response.preferences.required_free_days] == ["monday"]
    assert not outcome.schedule_result.preferences.required_free_days


def test_native_timetable_summary_describes_download_instead_of_apply():
    from app.ai.orchestration.agent_reply import localized_reply
    from app.schemas.assistant import AssistantChatResponse
    from app.schemas.timetable import BuildTimetableResponse

    response = AssistantChatResponse(
        intent="build_timetable",
        status="ok",
        reply="Preview",
        timetables=BuildTimetableResponse(found=True, combinations_examined=1, timetables=[]),
    )
    text = localized_reply(response, "ru")
    assert "скачайте" in text
    assert "Примените" not in text


@pytest.mark.parametrize(
    ("message", "expected"), [("атың кім?", "kk"), ("как тебя зовут?", "ru"), ("hi", "en")]
)
def test_native_language_is_detected_when_the_client_sends_none(message, expected):
    outcome = run(ScriptedProvider([ModelResponse(text="")]), message, language=None)
    assert outcome.response.language == expected


def test_step_progress_precedes_real_calls_and_never_exposes_model_text():
    provider = ScriptedProvider(
        [tool("get_course_details", {"course_code": "INF271"}), ModelResponse(text="PRIVATE CLAIM")]
    )
    params = dict(
        account=None,
        previous=None,
        state=None,
        answer=None,
        language="en",
        target_codes=[],
        turn_id="a" * 32,
        draft_revision=1,
        referenced_result=None,
    )
    steps = NativeAgent(service(provider), provider).run_steps(
        AssistantChatRequest(message="Show INF271"), **params
    )
    assert next(steps) == "Thinking about your request."
    assert len(provider.calls) == 0
    assert next(steps) == "Checking registration information."
    assert len(provider.calls) == 1
    assert next(steps) == "Thinking about your request."
    with pytest.raises(StopIteration) as finished:
        next(steps)
    assert len(provider.calls) == 2
    assert "PRIVATE CLAIM" not in finished.value.value.response.reply


def test_streamed_agent_steps_do_not_hold_deadline_context_across_yields():
    from contextvars import Context

    provider = ScriptedProvider([ModelResponse(text="ignored")])
    steps = service(provider).agent_chat_steps(
        AssistantChatRequest(message="hello"),
        account=None,
        previous=None,
        state=None,
        answer=None,
        language="en",
        target_codes=[],
        turn_id="a" * 32,
        draft_revision=1,
        referenced_result=None,
    )
    assert Context().run(next, steps) == "Thinking about your request."
    with pytest.raises(StopIteration) as finished:
        Context().run(next, steps)
    assert finished.value.value.response.reply


def test_small_talk_shows_the_model_reply():
    outcome = run(ScriptedProvider([ModelResponse(text="Привет! Чем помочь?")]), "Привет")
    assert outcome.response.reply == "Привет! Чем помочь?"
    assert outcome.response.status == "ok"
    assert outcome.response.tools_called == []


@pytest.mark.parametrize(
    "text",
    [
        "",
        "   ",
        "You can take INF351 next term.",
        "Sure, you are eligible for it.",
        "Да, ты можешь записаться на Машинное обучение.",
        "Осталось 3 места.",
        "Бұл курсқа тіркелуге болады.",
        "Привет! " * 100,
    ],
)
def test_empty_or_ungrounded_small_talk_falls_back_to_capabilities(text):
    outcome = run(ScriptedProvider([ModelResponse(text=text)]), "привет кто ты?", language="en")
    assert "Я BYTAN — помощник" in outcome.response.reply
    assert "INF351" not in outcome.response.reply
    assert outcome.response.tools_called == []


def test_model_text_never_shown_after_a_tool_ran_without_a_visible_result():
    provider = ScriptedProvider(
        [
            tool("update_preferences", {"required_free_days": ["friday"]}),
            ModelResponse(text="Done! Your timetable has no Friday classes."),
        ]
    )
    outcome = run(provider, "Friday must be free")
    assert "Done!" not in outcome.response.reply


def test_greeting_reaches_the_model_with_the_language():
    provider = ScriptedProvider([ModelResponse(text="Привет! Чем помочь?")])
    run(provider, "Привет, кто ты?", language="en")
    request = json.loads(provider.calls[0].messages[-1]["content"])
    assert request["request"] == "привет кто ты"
    assert request["language"] == "ru"


@pytest.mark.parametrize(
    "message",
    [
        "Хочу посмотреть места",
        "Нужно проверить конфликты",
        "Давай проверим конфликты",
        "Give me the sections",
        "Display the sections",
        "Look at the seats",
    ],
)
def test_imperative_or_desire_request_supersedes_the_pending_question(message):
    _, resumed = resume_outcomes(message)
    assert resumed == ["superseded"]
