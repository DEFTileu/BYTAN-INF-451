"""Two requests in one message, first-message language, fallback copy and route logging."""

import logging
from types import SimpleNamespace

import pytest

from app.ai.orchestration import local_intent
from app.ai.orchestration.guided_assistant import GOALS, TEXT, message_language
from app.ai.schemas.assistant_plan import AssistantPlan
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver

TWO_REQUESTS = [
    ("en", "Show seats and build a timetable for INF351"),
    ("ru", "Покажи места и собери расписание для INF351"),
    ("kk", "INF351 орындарын көрсет және кесте құрастыр"),
]
ACTION_TOOLS = {"build_timetable", "check_draft", "check_eligibility", "list_sections"}


def service(extractor=None):
    repository = FixtureRepository()
    return AssistantService(repository, StudentResolver(CatalogService(repository)), extractor)


def ask(assistant, method, message):
    return getattr(assistant, method)(AssistantChatRequest(message=message), account=None)


@pytest.mark.parametrize(("language", "message"), TWO_REQUESTS)
def test_guided_chat_asks_which_request_first_and_starts_nothing(language, message):
    result = ask(service(), "guided_chat", message)
    assert result.reply == TEXT[language]["ambiguous"]
    assert result.question is not None and result.question.stage == "goal"
    assert {option.id for option in result.question.options} <= set(GOALS)
    assert not ACTION_TOOLS & set(result.tools_called)
    assert result.timetables is None and result.sections == [] and result.eligible is None
    assert result.flow.goal is None and result.flow.selected_course_codes == []


@pytest.mark.parametrize(("language", "message"), TWO_REQUESTS)
def test_stateless_chat_asks_instead_of_acting_on_the_first_family(language, message):
    result = ask(service(), "chat", message)
    assert result.reply.startswith(TEXT[language]["ambiguous"])
    assert result.intent == "unsupported" and result.status == "insufficient_data"
    assert result.language == language
    assert result.tools_called == []
    assert result.timetables is None and result.sections == [] and result.eligible is None


@pytest.mark.parametrize(("language", "message"), TWO_REQUESTS)
def test_question_is_limited_to_the_matched_intents(monkeypatch, language, message):
    picked = AssistantPlan(intent="list_sections")
    ambiguous = SimpleNamespace(
        plan=picked,
        confidence="low",
        reason="multiple_intents",
        candidate=picked,
        matched=("list_sections", "build_timetable"),
    )
    monkeypatch.setattr("app.services.assistant.classify_locally", lambda _: ambiguous)
    guided = ask(service(), "guided_chat", message)
    assert [option.id for option in guided.question.options] == [
        "list_sections",
        "build_timetable",
    ]
    assert [option.title for option in guided.question.options] == [
        TEXT[language]["list_sections"],
        TEXT[language]["build_timetable"],
    ]
    stateless = ask(service(), "chat", message)
    assert TEXT[language]["list_sections"] in stateless.reply
    assert TEXT[language]["build_timetable"] in stateless.reply
    assert TEXT[language]["check_eligibility"] not in stateless.reply
    assert stateless.tools_called == []


@pytest.mark.parametrize(("language", "message"), TWO_REQUESTS)
def test_real_classifier_limits_the_question_to_exactly_the_two_matched_intents(language, message):
    result = ask(service(), "guided_chat", message)
    assert sorted(option.id for option in result.question.options) == [
        "build_timetable",
        "list_sections",
    ]


def test_answer_from_the_provider_is_kept_when_the_message_has_two_requests():
    class Provider:
        def extract(self, message):
            return AssistantPlan(intent="list_sections")

    result = ask(service(Provider()), "guided_chat", "Show seats and build a timetable for INF351")
    assert result.intent == "list_sections"
    assert result.question is None


def test_provider_failure_still_asks_instead_of_guessing():
    class Failing:
        def extract(self, message):
            raise RuntimeError("down")

    result = ask(service(Failing()), "guided_chat", "Show seats and build a timetable for INF351")
    assert result.reply == TEXT["en"]["ambiguous"]
    assert result.timetables is None


@pytest.mark.parametrize(
    ("language", "message"),
    [
        ("ru", "Можно ли взять курс INF351?"),
        ("kk", "INF351 курсына жарамдымын ба, қарап көр"),
    ],
)
def test_first_message_in_ru_or_kk_is_answered_in_that_language(language, message):
    result = ask(service(), "guided_chat", message)
    assert result.intent == "check_eligibility"
    assert result.reply == TEXT[language]["eligibility_result"]
    assert result.language == language


@pytest.mark.parametrize(
    ("language", "message"),
    [("ru", "Покажи места INF351"), ("kk", "INF351 орындарын көрсет")],
)
def test_first_sections_message_uses_the_message_language_not_english(language, message):
    result = ask(service(), "guided_chat", message)
    assert result.intent == "list_sections"
    assert result.reply == TEXT[language]["sections_result"]
    assert result.sections


def test_first_message_without_a_course_asks_for_one_in_the_message_language():
    result = ask(service(), "guided_chat", "Покажи места")
    assert result.status == "insufficient_data"
    assert result.reply == TEXT["ru"]["one_course"]


@pytest.mark.parametrize(
    ("language", "message"),
    [("en", "Hi!"), ("ru", "Привет"), ("kk", "Сәлем")],
)
def test_stateless_unsupported_message_gets_the_capabilities_text(language, message):
    result = ask(service(), "chat", message)
    assert result.intent == "unsupported" and result.status == "insufficient_data"
    assert result.reply == TEXT[language]["about"]
    assert "Name a course code" not in result.reply
    assert result.tools_called == []


def test_single_intent_message_is_unchanged():
    chat = ask(service(), "chat", "Show seats for INF351")
    guided = ask(service(), "guided_chat", "Show seats for INF351")
    expected = "Section IDs below are from the demo catalog for this session."
    assert (chat.intent, chat.reply) == ("list_sections", expected)
    assert (guided.intent, guided.reply) == (chat.intent, chat.reply)
    assert chat.sections == guided.sections and chat.sections


def test_credit_limit_question_gets_the_capabilities_text_not_a_course_prompt(monkeypatch):
    unsupported = AssistantPlan(intent="unsupported")
    monkeypatch.setattr(
        "app.services.assistant.classify_locally",
        lambda _: local_intent.LocalIntent(unsupported, "low", "no_match", unsupported),
    )
    result = ask(service(), "chat", "How many credits can I take?")
    assert result.reply == TEXT["en"]["about"]


PRIVATE = "zebra-private-note"


@pytest.fixture(autouse=True)
def route_logger_enabled(monkeypatch):
    # The migration tests run alembic's env.py, whose fileConfig() disables every logger that
    # already exists for the rest of the process; without this the log tests fail in a full run.
    monkeypatch.setattr(logging.getLogger("app.services.assistant"), "disabled", False)


def route_records(caplog):
    return [r for r in caplog.records if r.getMessage().startswith("assistant_route")]


@pytest.mark.parametrize(
    ("message", "fields"),
    [
        (
            f"Show seats for INF351 {PRIVATE}",
            "route=local intent=list_sections reason=single_match",
        ),
        (f"Hello {PRIVATE}", "route=fallback_no_provider intent=unsupported reason=no_match"),
        (
            f"Show seats and build a timetable {PRIVATE}",
            "route=fallback_no_provider intent=clarify reason=multiple_intents",
        ),
    ],
)
@pytest.mark.parametrize("method", ["chat", "guided_chat"])
def test_route_intent_and_reason_are_logged_without_the_message(caplog, method, message, fields):
    caplog.set_level(logging.INFO, logger="app.services.assistant")
    ask(service(), method, message)
    records = route_records(caplog)
    assert [r.getMessage() for r in records] == [f"assistant_route {fields}"]
    for record in caplog.records:
        assert PRIVATE not in record.getMessage()
        assert "INF351" not in record.getMessage()
        assert PRIVATE not in str(record.__dict__)


def test_provider_route_is_logged(caplog):
    class Provider:
        def extract(self, message):
            return AssistantPlan(intent="list_courses")

    caplog.set_level(logging.INFO, logger="app.services.assistant")
    ask(service(Provider()), "chat", "Hello")
    assert [r.getMessage() for r in route_records(caplog)] == [
        "assistant_route route=provider intent=list_courses reason=no_match"
    ]


@pytest.fixture(autouse=True)
def _logger_enabled():
    # alembic's fileConfig in the migration tests disables loggers that already exist.
    logging.getLogger("app.services.assistant").disabled = False


def _languages(result):
    return {result.language, result.flow.language if result.flow else result.language}


@pytest.mark.parametrize(
    "message", ["Show seats for INF351", "Hi!", "Build a timetable", "Show seats and build"]
)
def test_english_guided_replies_carry_language_en(message):
    assert _languages(ask(service(), "guided_chat", message)) == {"en"}


def test_english_completed_and_goal_replies_carry_language_en():
    assistant = service()
    greeting = assistant.guided_chat(
        AssistantChatRequest(message=" "), account=None, start=True, language="en"
    )
    assert greeting.language == "en"


def test_ui_language_is_the_fallback_for_a_message_without_letters():
    result = service().guided_chat(
        AssistantChatRequest(message="INF351?"),
        account=None,
        language="ru",
    )
    assert result.language == "ru"


@pytest.mark.parametrize(
    "text",
    [
        "Покажи места",
        "Можно ли взять курс INF351?",
        "Есть ли свободные места?",
        "Собери мне расписание",
        "Что ты умеешь?",
        "Какие курсы доступны",
        "Сделай мне расписание, пожалуйста",
        "Проверь мой черновик",
    ],
)
def test_common_russian_phrases_are_not_classified_as_kazakh(text):
    assert message_language(text) == "ru"


@pytest.mark.parametrize(
    "text",
    [
        "кесте жасап бер",
        "бос орын бар ма",
        "INF351 курсына жазыла аламын ба?",
        "маған кесте керек",
        "Сабақтар қабаттасады",
    ],
)
def test_kazakh_phrases_without_special_letters_are_still_kazakh(text):
    assert message_language(text) == "kk"
