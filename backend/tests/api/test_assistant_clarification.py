"""Two requests in one message are clarified in the signed-in persistent chat, never guessed."""

import logging

import pytest

from app.ai.orchestration.guided_assistant import TEXT
from tests.api.test_assistant_conversations import create_chat
from tests.api.test_assistant_guided import answer, turn

TWO_REQUESTS = [
    ("en", "Show seats for INF351 and build me a timetable"),
    ("ru", "Покажи места INF351 и собери мне расписание"),
    ("kk", "INF351 орындарын көрсет және кесте құрастыр"),
]


@pytest.fixture(autouse=True)
def _logger_enabled():
    # alembic's fileConfig in the migration tests disables loggers that already exist.
    logging.getLogger("app.services.assistant").disabled = False


def assert_clarified(result, language):
    assert result["reply"] == TEXT[language]["ambiguous"]
    assert result["question"]["stage"] == "goal"
    assert sorted(option["id"] for option in result["question"]["options"]) == [
        "build_timetable",
        "list_sections",
    ]
    assert result.get("timetables") is None and not result.get("section_details")
    assert result["flow"].get("goal") is None and result["flow"]["selected_course_codes"] == []
    assert not {"build_timetable", "list_sections"} & set(result["tools_called"])


@pytest.mark.parametrize(("language", "message"), TWO_REQUESTS)
@pytest.mark.parametrize("greeted", [False, True])
def test_two_requests_ask_which_one_first(client, language, message, greeted):
    chat, _ = create_chat(client, f"clarify-{language}-{greeted}@example.com")
    if greeted:
        chat, _ = turn(client, chat, action="start", language=language)
    chat, result = turn(client, chat, message=message, language=language)
    assert_clarified(result, language)


@pytest.mark.parametrize(
    ("option", "stage"), [("list_sections", "courses"), ("build_timetable", "courses")]
)
def test_picking_an_option_continues_normally(client, option, stage):
    chat, _ = create_chat(client, f"clarify-pick-{option}@example.com")
    chat, result = turn(client, chat, message=TWO_REQUESTS[0][1])
    chat, result = answer(client, chat, result, [option])
    assert result["question"]["stage"] == stage
    assert result["flow"]["goal"] == option
    assert result.get("timetables") is None


def test_single_intent_message_after_a_greeting_is_unchanged(client):
    chat, _ = create_chat(client, "clarify-single@example.com")
    chat, _ = turn(client, chat, action="start", language="en")
    chat, result = turn(client, chat, message="Show seats for INF351")
    assert result["intent"] == "list_sections"
    assert result["section_details"]
    assert result.get("question") is None or result["question"]["stage"] == "goal"


def test_route_log_has_only_route_intent_and_reason(client, caplog):
    caplog.set_level(logging.INFO, logger="app.services.assistant")
    chat, _ = create_chat(client, "clarify-log@example.com")
    chat, _ = turn(client, chat, action="start", language="en")
    turn(client, chat, message="Show seats for INF351 and build me a timetable zebra-note")
    routes = [
        r.getMessage() for r in caplog.records if r.getMessage().startswith("assistant_route")
    ]
    assert routes == [
        "assistant_route route=fallback_no_provider intent=clarify reason=multiple_intents"
    ]
    assert all("zebra-note" not in r.getMessage() for r in caplog.records)
