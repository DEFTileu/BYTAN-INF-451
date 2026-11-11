"""Assistant turns over HTTP, through the keyword router (no OpenRouter key in tests)."""

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from bytan.assistant import agent, fallback
from bytan.config import Settings
from bytan.db import Account, SessionLocal
from bytan.main import app


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))


def parse(body: str) -> list[tuple[str, dict]]:
    events = []
    for block in body.strip().split("\n\n"):
        fields = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((fields["event"], json.loads(fields["data"])))
    return events


def turn(client: TestClient, text: str) -> list[tuple[str, dict]]:
    chat = client.post("/api/chats", json={}).json()
    response = client.post(f"/api/chats/{chat['id']}/messages", json={"text": text})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    return parse(response.text)


def assert_stream_shape(events: list[tuple[str, dict]]) -> None:
    names = [name for name, _ in events]
    assert names[-1] == "done"
    first_delta = names.index("delta")
    # Tool events and their cards come before the streamed text.
    assert all(n in ("tool", "card", "variants", "question") for n in names[:first_delta])
    assert names.count("delta") >= 1 and all(n == "delta" for n in names[first_delta:-1])


def tool_finals(events):
    return [data for name, data in events if name == "tool" and data["status"] != "running"]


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
    client.post(f"/api/chats/{chat['id']}/messages", json={"text": "Build a conflict-free timetable"})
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
    client.post("/api/auth/register", json={"email": "empty@sdu.edu.kz", "password": "password123"})
    client.post("/api/auth/login", json={"email": "empty@sdu.edu.kz", "password": "password123"})
    with SessionLocal() as db:
        db.scalar(select(Account).where(Account.email == "empty@sdu.edu.kz")).transcript = []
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
    events = parse(client.post(f"/api/chats/{chat['id']}/messages", json={"text": "hello"}).text)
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
