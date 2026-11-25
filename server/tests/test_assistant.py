"""V1 assistant turns through the WebSocket, with the keyword router or a scripted model."""

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from bytan.assistant import agent, fallback
from bytan.config import Settings
from bytan.db import Account, SessionLocal
from bytan.main import app
from tests.conftest import ws_turn
from tests.evals.harness import ScriptedProvider


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))


def turn(client: TestClient, text: str) -> list[tuple[str, dict]]:
    chat = client.post("/api/chats", json={}).json()
    return ws_turn(client, chat["id"], {"text": text})


def assert_stream_shape(events: list[tuple[str, dict]]) -> None:
    names = [name for name, _ in events]
    assert names[-1] == "done"
    first_delta = names.index("delta")
    # Tool events and their cards come before the streamed text.
    assert all(n in ("tool", "card", "variants", "question") for n in names[:first_delta])
    assert names.count("delta") >= 1 and all(n == "delta" for n in names[first_delta:-1])


def tool_finals(events):
    return [data for name, data in events if name == "tool" and data["status"] != "running"]


def test_v1_routes_availability_and_specific_eligibility_through_model_tools(signed_in, client, monkeypatch):
    provider = ScriptedProvider([
        {"calls": [{"name": "get_available_courses", "arguments": {}}]},
        {"text": "Here are the available courses."},
        {"calls": [{"name": "check_eligibility", "arguments": {"code": "INF451"}}]},
        {"text": "INF451 requires INF351."},
    ])
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="scripted"))
    monkeypatch.setattr(agent.llm, "stream_chat", provider)
    chat = client.post("/api/chats", json={}).json()
    available = ws_turn(client, chat["id"], {"text": "What courses can I take?"})
    eligible = ws_turn(client, chat["id"], {"text": "Can I take INF451?"})

    for frames, name in ((available, "get_available_courses"), (eligible, "check_eligibility")):
        assert_stream_shape(frames)
        assert [(t["name"], t["status"]) for t in tool_finals(frames)] == [(name, "ok")]
    prompt = provider.seen[0]["messages"][0]["content"]
    assert "available options use get_available_courses" in prompt
    assert "specific eligibility verdict use check_eligibility" in prompt
    assert "INF361" in json.loads(provider.seen[1]["messages"][-1]["content"])["data"]["codes"]
    verdict = json.loads(provider.seen[3]["messages"][-1]["content"])["data"]["check"]
    assert verdict["eligible"] is False and "INF351" in verdict["missing"]
    assert not provider.rounds


def test_build_timetable_streams_variants(signed_in, client):
    events = turn(client, "Build a conflict-free timetable")
    assert_stream_shape(events)
    running = events[0]
    assert running == ("tool", {"id": running[1]["id"], "name": "build_timetable", "status": "running", "note": ""})
    finals = tool_finals(events)
    assert finals[0]["name"] == "build_timetable" and finals[0]["status"] == "ok"
    names = [name for name, _ in events]
    assert names.index("variants") < names.index("delta")
    variants = next(data for name, data in events if name == "variants")["variants"]
    assert 1 <= len(variants) <= 3 and variants[0]["id"] == "A"
    done = events[-1][1]
    assert done["role"] == "assistant" and done["text"]
    assert [t["name"] for t in done["tools"]] == ["build_timetable"]
    assert done["cards"][0]["kind"] == "variants"


def test_timetable_saved_as_chat_title_and_meta(signed_in, client):
    chat = client.post("/api/chats", json={}).json()
    ws_turn(client, chat["id"], {"text": "Build a conflict-free timetable"})
    body = client.get(f"/api/chats/{chat['id']}").json()
    assert body["title"] == "Build a conflict-free timetable"
    assert body["messages"][0]["role"] == "user" and body["messages"][1]["role"] == "assistant"
    assert body["variants"] and body["variants"][0]["id"] == "A"
    assert body["messages"][1]["tools"][0]["name"] == "build_timetable"


def test_locked_course_returns_locked_chain(signed_in, client):
    # INF451 needs INF351, which needs INF271 (failed, but still planned): the chain shows that.
    events = turn(client, "Why is INF451 locked?")
    assert_stream_shape(events)
    assert [t["name"] for t in tool_finals(events)] == ["explain_locked_course", "get_prerequisites"]
    locked = next(data for name, data in events if name == "card" and data["kind"] == "locked")
    chain = locked["data"]["chain"]
    assert locked["data"]["code"] == "INF451"
    assert chain[-1] == {"code": "INF451", "state": "locked"}
    assert {"code": "INF351", "state": "planned"} in chain


def test_recommendations_return_recommend_card(signed_in, client):
    events = turn(client, "Suggest an elective for me")
    assert_stream_shape(events)
    assert [t["name"] for t in tool_finals(events)][:2] == ["get_recommendation_candidates", "recommend_courses"]
    recommend = next(data for name, data in events if name == "card" and data["kind"] == "recommend")
    assert recommend["data"]["credit_limit"] == 21
    assert all({"code", "title", "score", "reasons"} <= set(item) for item in recommend["data"]["items"])


def test_missing_transcript_gives_missing_data_card(client):
    client.post("/api/auth/register", json={"email": "empty@example.com", "password": "password123"})
    client.post("/api/auth/login", json={"email": "empty@example.com", "password": "password123"})
    with SessionLocal() as db:
        db.scalar(select(Account).where(Account.email == "empty@example.com")).transcript = []
        db.commit()
    events = turn(client, "Why is INF451 locked?")
    assert_stream_shape(events)
    assert tool_finals(events)[0]["status"] == "insufficient_data"
    card = next(data for name, data in events if name == "card")
    assert card == {"kind": "missing_data", "data": {"what": "transcript"}}
    assert "transcript" in events[-1][1]["text"]


def test_error_event_keeps_user_message(signed_in, client, monkeypatch):
    def broken(*_args, **_kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr(agent.fallback, "route", broken)
    chat = client.post("/api/chats", json={}).json()
    events = ws_turn(client, chat["id"], {"text": "hello"})
    assert events == [("error", {"error": "assistant_failed",
                                 "message": "The assistant could not answer. Your message is saved; try again."})]
    messages = client.get(f"/api/chats/{chat['id']}").json()["messages"]
    assert [m["role"] for m in messages] == ["user"]


@pytest.mark.parametrize("text, intent", [
    ("Build a timetable", "build"),
    ("Построй расписание", "build"),
    ("Бүгін кесте құр", "build"),
    ("Why is INF451 locked?", "explain"),
    ("Почему INF451 закрыт?", "explain"),
    ("Can I take INF451?", "eligibility"),
    ("Before 10 and free friday", "preferences"),
    ("Посоветуй элективный курс", "suggest"),
    ("Tell me about MAT161", "details"),
    ("What is left in my plan?", "plan"),
    ("hello", "help"),
])
def test_keyword_router_intents(text, intent):
    assert fallback.route(text).intent == intent


def test_preferences_turn_saves_and_asks(signed_in, client):
    events = turn(client, "Before 10 and free friday please")
    assert_stream_shape(events)
    assert [t["name"] for t in tool_finals(events)] == ["update_preferences", "build_timetable", "ask_question"]
    question = next(data for name, data in events if name == "question")
    assert [o["id"] for o in question["options"]] == ["A", "B", "C"][:len(question["options"])]
    prefs = next(data for name, data in events if name == "card" and data["kind"] == "preferences")
    assert prefs["data"] == {"earliest_start": "10:00", "free_days": ["fri"]}


def test_demo_available_courses_include_draft_courses_before_semester(signed_in, client):
    events = turn(client, "какие курсы мне доступны")
    done = events[-1][1]
    assert "INF271" in done["text"]
    assert "INF351" in done["text"]
    assert "INF361" in done["text"]
    assert "draft" in done["text"].lower()
    assert "registered" in done["text"].lower()


def test_demo_context_marks_existing_plan_as_unregistered(signed_in, client):
    events = turn(client, "What is left in my plan?")
    answer = events[-1][1]["text"].lower()
    assert "draft" in answer and "registered" in answer


def test_offline_build_uses_student_selected_courses(signed_in, client):
    events = turn(client, "Build a timetable for MAT271 and INF361")
    variant = next(data for name, data in events if name == "variants")["variants"][0]
    assert {m["course_code"] for m in variant["meetings"]} == {"MAT271", "INF361"}


def test_demo_recommendations_do_not_treat_draft_as_selected(signed_in, client):
    events = turn(client, "Suggest an elective for me")
    card = next(data for name, data in events if name == "card" and data["kind"] == "recommend")
    assert "credits_after" not in card["data"]


@pytest.mark.parametrize("text", [
    "Build a timetable with INF361 instead of MAT271",
    "Построй расписание с INF361 вместо MAT271",
    "Build a timetable without MAT271",
    "Build a timetable with INF361 but not MAT271",
])
def test_offline_build_asks_for_explicit_list_when_replacing_courses(signed_in, client, text):
    events = turn(client, text)
    assert not any(name == "variants" for name, _ in events)
    assert "build a timetable for" in events[-1][1]["text"].lower()


def test_offline_build_without_conflicts_is_not_course_exclusion(signed_in, client):
    events = turn(client, "Build a timetable without conflicts for MAT271 and INF361")
    variant = next(data for name, data in events if name == "variants")["variants"][0]
    assert {m["course_code"] for m in variant["meetings"]} == {"MAT271", "INF361"}


def test_offline_clarification_followed_by_full_build_command(signed_in, client):
    chat = client.post("/api/chats", json={}).json()
    first = ws_turn(client, chat["id"], {"text": "Build timetable with INF361 instead of MAT271"})
    assert "build a timetable for" in first[-1][1]["text"].lower()
    second = ws_turn(client, chat["id"], {"text": "Build a timetable for INF361"})
    variant = next(data for name, data in second if name == "variants")["variants"][0]
    assert {m["course_code"] for m in variant["meetings"]} == {"INF361"}
