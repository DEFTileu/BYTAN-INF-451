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

    async def fake_stream(messages, tools):
        for part in ["Hel", "lo, ", "student."]:
            yield {"type": "text", "text": part}

    monkeypatch.setattr(agent.llm, "stream_chat", fake_stream)
    events = ws_turn(client, new_chat(client), {"text": "hi"})
    assert events[:-1] == [("delta", {"text": t}) for t in ["Hel", "lo, ", "student."]]
    assert events[-1][0] == "done" and events[-1][1]["text"] == "Hello, student."


def test_signed_out_socket_gets_unauthenticated(signed_in, client):
    chat_id = new_chat(client)
    stranger = TestClient(app)
    assert ws_turn(stranger, chat_id, {"text": "hi"}) == [
        ("error", {"error": "unauthenticated", "message": "Sign in to continue"})]


def test_bad_body_is_an_error_event(signed_in, client):
    with client.websocket_connect(f"/api/chats/{new_chat(client)}/ws") as ws:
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

    async def slow_stream(messages, tools):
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
