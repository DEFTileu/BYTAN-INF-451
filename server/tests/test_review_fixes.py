"""Regression tests for the server review findings: answers that match tool results, bad tool
arguments, passed courses, input limits, stream headers, retries and saving from a question."""

import json

from fastapi.testclient import TestClient
from sqlalchemy import select

from bytan.assistant import agent, fallback
from bytan.assistant.agent import Turn
from bytan.assistant.tools import TOOLS, Ctx
from bytan.catalog import Student, catalog
from bytan.config import Settings
from bytan.db import Account, MessageRow, SessionLocal

EMAIL = "student@sdu.edu.kz"


def no_llm(monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))


def parse(body: str) -> list[tuple[str, dict]]:
    events = []
    for block in body.strip().split("\n\n"):
        fields = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((fields["event"], json.loads(fields["data"])))
    return events


def send(client: TestClient, chat_id: str, text: str, answer=None) -> list[tuple[str, dict]]:
    body = {"text": text} | ({"answer": answer} if answer else {})
    response = client.post(f"/api/chats/{chat_id}/messages", json=body)
    assert response.status_code == 200
    return parse(response.text)


def new_chat(client: TestClient) -> str:
    return client.post("/api/chats", json={}).json()["id"]


def delta_text(events) -> str:
    return "".join(data["text"] for name, data in events if name == "delta")


def ctx_for(db) -> Ctx:
    acc = db.scalar(select(Account).where(Account.email == EMAIL))
    return Ctx(account=acc, student=Student.of(acc), cat=catalog(), db=db, chat=None)


def test_unknown_course_answer_says_what_the_tool_said(signed_in, client, monkeypatch):
    no_llm(monkeypatch)  # B2
    events = send(client, new_chat(client), "Why is ZZZ999 locked?")
    assert delta_text(events) == "I don't know a course called ZZZ999"
    assert events[-1][0] == "done" and events[-1][1]["text"] == "I don't know a course called ZZZ999"


def test_passed_course_is_not_locked(signed_in, client, monkeypatch):
    no_llm(monkeypatch)  # R3
    events = send(client, new_chat(client), "Why is MAT161 locked?")
    assert not any(name == "card" and data["kind"] == "locked" for name, data in events)
    explain = next(d for n, d in events if n == "tool" and d["name"] == "explain_locked_course" and d["status"] != "running")
    assert explain["status"] == "ok" and explain["note"] == "already passed"
    assert events[-1][1]["text"] == "You already passed MAT161 with B."


def test_preferences_rejects_bad_clock_time_in_build(signed_in, client):
    body = {"course_codes": ["INF451"], "preferences": {"earliest_start": "late"}}
    response = client.post("/api/plan/build", json=body)
    assert response.status_code == 422
    assert response.json()["error"] == "invalid"


def test_update_preferences_tool_rejects_bad_clock_time(signed_in):  # R4
    with SessionLocal() as db:
        turn = Turn(ctx_for(db))
        list(turn.run("update_preferences", {"earliest_start": "99:99"}))
        assert turn.last.status == "error"


def test_bad_argument_types_become_tool_errors(signed_in):  # R5
    with SessionLocal() as db:
        ctx = ctx_for(db)
        bad_limit = TOOLS["recommend_courses"].run(ctx, limit="5")
        bad_options = TOOLS["ask_question"].run(ctx, title="Pick", options=["a"])
    assert bad_limit.status == "error" and bad_limit.note == "bad arguments"
    assert bad_options.status == "error" and bad_options.note == "bad arguments"


def test_stream_headers_disable_caching_and_buffering(signed_in, client, monkeypatch):  # R6
    no_llm(monkeypatch)
    response = client.post(f"/api/chats/{new_chat(client)}/messages", json={"text": "hello"})
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-accel-buffering"] == "no"


def test_retry_does_not_duplicate_user_message(signed_in, client, monkeypatch):  # R1
    no_llm(monkeypatch)
    real_route = fallback.route
    calls = {"n": 0}

    def flaky(text):
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("boom")
        return real_route(text)

    monkeypatch.setattr(agent.fallback, "route", flaky)
    chat_id = new_chat(client)
    first = send(client, chat_id, "hello")
    assert first[0][0] == "error"
    second = send(client, chat_id, "hello")
    assert second[-1][0] == "done"
    messages = client.get(f"/api/chats/{chat_id}").json()["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant"]


def test_answering_save_question_saves_variant(signed_in, client, monkeypatch):  # R2
    no_llm(monkeypatch)
    chat_id = new_chat(client)
    asked = send(client, chat_id, "Before 10 and free friday please")
    question = next(d for n, d in asked if n == "question")
    assert len(question["options"]) >= 2
    pick = question["options"][1]["id"]

    events = send(client, chat_id, f"Variant {pick}", answer={question["id"]: [pick]})
    names = [name for name, _ in events]
    assert "tool" not in names
    saved = next(d for n, d in events if n == "card")
    assert saved == {"kind": "saved", "data": {"variant": saved["data"]["variant"]}}
    assert saved["data"]["variant"]["id"] == pick
    text = f"Saved variant {pick}. Enroll in these sections in the SDU portal yourself."
    assert delta_text(events) == text
    assert events[-1] [1]["text"] == text

    chat = client.get(f"/api/chats/{chat_id}").json()
    assert chat["saved"]["variant"]["id"] == pick
    assert chat["messages"][-1]["text"] == text


def test_length_limits_on_chat_title_and_profile(signed_in, client):  # suggestion 8
    assert client.post("/api/chats", json={"title": "x" * 81}).status_code == 422
    assert client.patch("/api/me", json={"first_name": "x" * 81}).status_code == 422
    assert client.patch("/api/me", json={"program": "x" * 121}).status_code == 422
    assert client.patch("/api/me", json={"program": "x" * 120}).status_code == 200
