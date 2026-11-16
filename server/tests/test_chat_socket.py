"""The chat WebSocket: auth, origin, bad input, and model text streamed as it arrives."""

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from bytan.assistant import agent
from bytan.config import Settings
from bytan.main import app
from tests.conftest import ws_turn


def new_chat(client: TestClient) -> str:
    return client.post("/api/chats", json={}).json()["id"]


def test_model_text_is_sent_as_it_arrives(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="k"))

    seen = {}

    async def fake_stream(messages, tools, session_id=None):
        seen["session_id"] = session_id
        for part in ["Hel", "lo, ", "student."]:
            yield {"type": "text", "text": part}

    monkeypatch.setattr(agent.llm, "stream_chat", fake_stream)
    chat_id = new_chat(client)
    events = ws_turn(client, chat_id, {"text": "hi"})
    assert seen["session_id"] == chat_id
    assert events[:-1] == [("delta", {"text": t}) for t in ["Hel", "lo, ", "student."]]
    assert events[-1][0] == "done" and events[-1][1]["text"] == "Hello, student."


def test_signed_out_socket_gets_unauthenticated(signed_in, client):
    chat_id = new_chat(client)
    stranger = TestClient(app)
    assert ws_turn(stranger, chat_id, {"text": "hi"}) == [
        ("error", {"error": "unauthenticated", "message": "Sign in to continue"})]


def test_bad_body_is_an_error_event(signed_in, client):
    with client.websocket_connect(f"/api/chats/{new_chat(client)}/ws") as ws:
        ws.send_json({})
        assert ws.receive_json()["event"] == "ready"
        ws.send_json({"nope": 1})
        assert ws.receive_json()["data"]["error"] == "invalid"

def test_foreign_origin_is_refused(signed_in, client):
    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect(f"/api/chats/{new_chat(client)}/ws",
                                      headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    assert closed.value.code == 1008


def test_same_origin_is_allowed(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))
    with client.websocket_connect(f"/api/chats/{new_chat(client)}/ws",
                                  headers={"origin": "http://testserver"}) as ws:
        ws.send_json({"text": "hello"})
        assert ws.receive_json()["event"] in ("tool", "delta")


def test_disconnect_cancels_the_model_call_and_saves_only_the_user_message(signed_in, client, monkeypatch):
    import asyncio
    import time

    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="k"))
    state = {"cancelled": False}

    async def slow_stream(messages, tools, session_id=None):
        yield {"type": "text", "text": "Thinking"}
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise
        yield {"type": "text", "text": " never sent"}

    monkeypatch.setattr(agent.llm, "stream_chat", slow_stream)
    chat_id = new_chat(client)
    started = time.monotonic()
    with client.websocket_connect(f"/api/chats/{chat_id}/ws") as ws:
        ws.send_json({"text": "hi"})
        assert ws.receive_json() == {"event": "delta", "data": {"text": "Thinking"}}
    assert time.monotonic() - started < 5
    assert state["cancelled"]
    assert [m["role"] for m in client.get(f"/api/chats/{chat_id}").json()["messages"]] == ["user"]

    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))
    assert ws_turn(client, chat_id, {"text": "hi"})[-1][0] == "done"
    assert [m["role"] for m in client.get(f"/api/chats/{chat_id}").json()["messages"]] == ["user", "assistant"]


def test_model_error_before_any_output_falls_back_to_keyword_router(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="k"))

    async def no_provider(messages, tools, session_id=None):
        raise agent.llm.LLMError("OpenRouter answered 404")
        yield  # pragma: no cover

    monkeypatch.setattr(agent.llm, "stream_chat", no_provider)
    events = ws_turn(client, new_chat(client), {"text": "Build a conflict-free timetable"})
    assert events[-1][0] == "done"
    assert any(n == "tool" and d["name"] == "build_timetable" for n, d in events)


def test_model_error_after_text_is_an_error_not_a_second_answer(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="k"))

    async def breaks_midway(messages, tools, session_id=None):
        yield {"type": "text", "text": "Partly"}
        raise agent.llm.LLMError("connection dropped")

    monkeypatch.setattr(agent.llm, "stream_chat", breaks_midway)
    chat_id = new_chat(client)
    events = ws_turn(client, chat_id, {"text": "Build a conflict-free timetable"})
    assert [n for n, _ in events] == ["delta", "error"]
    assert [m["role"] for m in client.get(f"/api/chats/{chat_id}").json()["messages"]] == ["user"]


def test_ticket_opens_the_socket_from_an_allowed_site(signed_in, client, monkeypatch):
    from dataclasses import replace
    from bytan.routes import chats
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))
    monkeypatch.setattr(chats, "settings", lambda: replace(Settings(), allowed_origins=("https://bytan.example",), assistant_v2=False))
    chat_id = new_chat(client)
    ticket = client.post(f"/api/chats/{chat_id}/socket").json()["ticket"]
    stranger = TestClient(app)  # no cookies: the ticket alone authenticates
    with stranger.websocket_connect(f"/api/chats/{chat_id}/ws",
                                    headers={"origin": "https://bytan.example"}) as ws:
        ws.send_json({"text": "hello", "ticket": ticket})
        assert ws.receive_json()["event"] in ("tool", "delta")


def test_ticket_is_bound_to_its_chat(signed_in, client):
    ticket = client.post(f"/api/chats/{new_chat(client)}/socket").json()["ticket"]
    other = new_chat(client)
    with TestClient(app).websocket_connect(f"/api/chats/{other}/ws") as ws:
        ws.send_json({"text": "hi", "ticket": ticket})
        assert ws.receive_json()["data"]["error"] == "unauthenticated"


def test_ticket_needs_your_own_chat(signed_in, client):
    from tests.test_chats import other_account
    chat_id = new_chat(client)
    assert other_account().post(f"/api/chats/{chat_id}/socket").status_code == 404


def test_a_ticket_in_the_url_is_not_read(signed_in, client):
    chat_id = new_chat(client)
    ticket = client.post(f"/api/chats/{chat_id}/socket").json()["ticket"]
    with TestClient(app).websocket_connect(f"/api/chats/{chat_id}/ws?ticket={ticket}") as ws:
        ws.send_json({"text": "hi"})
        assert ws.receive_json()["data"]["error"] == "unauthenticated"


def test_a_ticket_dies_with_logout(signed_in, client):
    chat_id = new_chat(client)
    ticket = client.post(f"/api/chats/{chat_id}/socket").json()["ticket"]
    client.post("/api/auth/logout")
    with TestClient(app).websocket_connect(f"/api/chats/{chat_id}/ws") as ws:
        ws.send_json({"text": "hi", "ticket": ticket})
        assert ws.receive_json()["data"]["error"] == "unauthenticated"


def _until_done(ws):
    events = []
    while True:
        frame = ws.receive_json()
        events.append(frame["event"])
        if frame["event"] in ("done", "error"):
            return events


def test_one_socket_serves_every_turn_of_a_chat(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))
    chat_id = new_chat(client)
    ticket = client.post(f"/api/chats/{chat_id}/socket").json()["ticket"]
    with TestClient(app).websocket_connect(f"/api/chats/{chat_id}/ws") as ws:
        ws.send_json({"ticket": ticket})
        assert ws.receive_json()["event"] == "ready"
        ws.send_json({"text": "hello"})
        assert _until_done(ws)[-1] == "done"
        ws.send_json({"text": "Build a conflict-free timetable"})
        assert _until_done(ws)[-1] == "done"
    assert len(client.get(f"/api/chats/{chat_id}").json()["messages"]) == 4


def test_an_open_socket_stops_working_after_logout(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))
    chat_id = new_chat(client)
    ticket = client.post(f"/api/chats/{chat_id}/socket").json()["ticket"]
    with TestClient(app).websocket_connect(f"/api/chats/{chat_id}/ws") as ws:
        ws.send_json({"ticket": ticket})
        assert ws.receive_json()["event"] == "ready"
        client.post("/api/auth/logout")
        ws.send_json({"text": "hello"})
        assert ws.receive_json()["data"]["error"] == "unauthenticated"


def test_model_receives_demo_planning_context(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="k"))
    seen = {}

    async def fake_stream(messages, tools, session_id=None):
        seen["system"] = messages[0]["content"]
        yield {"type": "text", "text": "Ready to plan."}

    monkeypatch.setattr(agent.llm, "stream_chat", fake_stream)
    ws_turn(client, new_chat(client), {"text": "Help me plan"})
    assert "demo scenario" in seen["system"]
    assert "not enrolled or registered" in seen["system"]
    assert "actual date" in seen["system"]


def test_model_can_build_and_save_selected_demo_courses(signed_in, client, monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key="k"))
    rounds = 0

    async def fake_stream(messages, tools, session_id=None):
        nonlocal rounds
        rounds += 1
        if rounds == 1:
            yield {"type": "calls", "calls": [{"id": "call1", "name": "build_timetable",
                    "arguments": '{"course_codes":["MAT271","INF361"]}'}]}
        else:
            yield {"type": "text", "text": "Here is your demo timetable."}

    monkeypatch.setattr(agent.llm, "stream_chat", fake_stream)
    chat_id = new_chat(client)
    events = ws_turn(client, chat_id, {"text": "Build MAT271 and INF361"})
    variant = next(data for name, data in events if name == "variants")["variants"][0]
    assert {meeting["course_code"] for meeting in variant["meetings"]} == {"MAT271", "INF361"}
    saved = client.put(f"/api/chats/{chat_id}/plan", json={"variant_id": variant["id"]})
    assert saved.status_code == 200
    assert client.get(f"/api/chats/{chat_id}").json()["saved"]["variant"]["id"] == variant["id"]
