"""The chat socket with the v2 flag (spec §7.4): frames with turn_id and seq, plan events, Stop, and the flag off."""

import asyncio
import time
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect

from bytan.assistant import llm, turn_v2
from bytan.config import Settings
from bytan.db import ChatPlanHistoryRow, ChatPlanRow, SessionLocal
from bytan.plan_service import PlanError, PlanService
from bytan.routes import chats
from tests.assistant_v2 import make_account
from tests.conftest import ws_turn
from tests.evals.harness import DemoLoader


def new_chat(client) -> str:
    return client.post("/api/chats", json={}).json()["id"]


def raw_turn(client, chat_id: str, body: dict, *, planner: bool = False) -> list[dict]:
    """The frames of one turn, whole: {event, turn_id, seq, data}."""
    frames = []
    base = "/api/planner/chats" if planner else "/api/chats"
    with client.websocket_connect(f"{base}/{chat_id}/ws") as ws:
        ws.send_json(body)
        while True:
            frame = ws.receive_json()
            frames.append(frame)
            if frame["event"] in ("done", "error"):
                return frames


@pytest.fixture
def v2(monkeypatch):
    """The flag on, the demo as the curriculum, and no model key (so the keyword router answers)."""
    monkeypatch.setattr(chats, "settings", lambda: Settings(assistant_v2=True))
    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(assistant_v2=True, openrouter_key=""))
    monkeypatch.setattr(chats, "v2_loader", lambda auth, db: DemoLoader())


def test_with_the_flag_off_the_socket_still_runs_the_v1_agent(signed_in, client):
    events = ws_turn(client, new_chat(client), {"text": "привет"})
    assert events[-1][0] == "done"
    frames = raw_turn(client, new_chat(client), {"text": "hi"})
    assert all(set(f) == {"event", "data"} for f in frames)  # no turn_id, no seq: nothing of v2 shows


def test_with_the_flag_off_a_chat_is_the_v1_shape(signed_in, client):
    chat_id = new_chat(client)
    ws_turn(client, chat_id, {"text": "hi"})
    chat = client.get(f"/api/chats/{chat_id}").json()
    assert "term_id" not in chat["messages"][0] and set(chat) == {"id", "title", "messages", "variants", "saved"}


def test_every_frame_carries_the_turn_id_and_a_rising_seq(signed_in, client, v2):
    frames = raw_turn(client, new_chat(client), {"term_id": "s5", "text": "добавь INF271"})
    assert len({f["turn_id"] for f in frames}) == 1
    assert [f["seq"] for f in frames] == list(range(1, len(frames) + 1))
    names = [f["event"] for f in frames]
    assert "plan" in names and names[-1] == "done"
    plan = next(f for f in frames if f["event"] == "plan")["data"]
    assert plan["term_id"] == "s5" and plan["version"] == 1 and "INF271" in [c["code"] for c in plan["view"]["courses"]]


def test_new_chat_keeps_plan_changes_and_preferences_out_of_other_chats(signed_in, client, v2):
    legacy_id = new_chat(client)
    legacy = client.get("/api/plan").json()
    response = client.post("/api/plan/ops", json={
        "expected_version": legacy["version"],
        "ops": [{"op": "set_preferences", "free_days": [{"day": "mon", "hard": True}]}],
    })
    assert response.status_code == 200
    legacy = response.json()["view"]

    first_id = client.post("/api/chats", json={"isolated_plan": True}).json()["id"]
    first_path = f"/api/planner/chats/{first_id}/plan?term=s5"
    first = client.get(first_path).json()
    assert first["preferences"]["free_days"] == []

    frames = raw_turn(client, first_id, {"term_id": "s5", "text": "добавь INF271"}, planner=True)
    assert frames[-1]["event"] == "done"
    after_chat = client.get(first_path).json()
    assert "INF271" in {course["code"] for course in after_chat["courses"]}
    response = client.post(first_path.replace("/plan?", "/plan/ops?"), json={
        "expected_version": after_chat["version"],
        "ops": [{"op": "set_preferences", "free_days": [{"day": "fri", "hard": True}]}],
    })
    assert response.status_code == 200
    updated = response.json()["view"]

    second_id = client.post("/api/chats", json={"isolated_plan": True}).json()["id"]
    second_path = f"/api/planner/chats/{second_id}/plan?term=s5"
    second = client.get(second_path).json()
    assert second["preferences"]["free_days"] == []
    assert "INF271" not in {course["code"] for course in second["courses"]}
    assert second["can_undo"] is False
    another_term = client.get(f"/api/planner/chats/{first_id}/plan?term=s6").json()
    assert another_term["preferences"]["free_days"] == [] and not another_term["can_undo"]
    assert client.get("/api/plan?term=s6").json()["preferences"]["free_days"] == [
        {"day": "mon", "hard": False},
    ]
    assert client.get(first_path).json() == updated
    assert client.get(f"/api/planner/chats/{legacy_id}/plan").json() == legacy
    with SessionLocal() as db:
        row = db.scalars(select(ChatPlanRow).filter_by(chat_id=first_id, term_id="s5")).one()
        plan_id = row.id
        assert db.scalars(select(ChatPlanHistoryRow).filter_by(plan_id=plan_id)).first() is not None

    assert client.delete(f"/api/chats/{first_id}").status_code == 204
    with SessionLocal() as db:
        assert db.scalars(select(ChatPlanRow).filter_by(chat_id=first_id)).first() is None
        assert db.scalars(select(ChatPlanHistoryRow).filter_by(plan_id=plan_id)).first() is None
    assert client.get(f"/api/planner/chats/{legacy_id}/plan").json() == legacy
    assert client.get(second_path).json() == second


def test_isolated_chat_always_uses_its_v2_plan_with_the_global_flag_off(signed_in, client, monkeypatch):
    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(openrouter_key=""))
    chat_id = client.post("/api/chats", json={"isolated_plan": True}).json()["id"]
    legacy_frames = raw_turn(client, chat_id, {"text": "пятница свободна"})
    assert legacy_frames[-1]["data"]["error"] == "planner_socket_required"
    assert client.get(f"/api/chats/{chat_id}").json()["isolated_plan"] is True
    frames = raw_turn(client, chat_id, {"term_id": "s5", "text": "пятница свободна"}, planner=True)
    assert frames[-1]["event"] == "done"
    assert "turn_id" in frames[-1]
    scoped = client.get(f"/api/planner/chats/{chat_id}/plan").json()
    assert scoped["preferences"]["free_days"] == [{"day": "fri", "hard": True}]
    assert client.get("/api/plan").json()["preferences"]["free_days"] == []


def test_chat_plan_returns_not_found_for_another_account(signed_in, client):
    chat_id = client.post("/api/chats", json={"isolated_plan": True}).json()["id"]
    assert client.get(f"/api/planner/chats/{chat_id}/plan").status_code == 200

    with TestClient(client.app) as other:
        assert other.post("/api/auth/register", json={
            "email": "other@example.com", "password": "password123",
        }).status_code == 200
        assert other.get(f"/api/planner/chats/{chat_id}/plan").status_code == 404


def test_creating_a_plan_for_a_just_deleted_chat_reports_not_found():
    with SessionLocal() as db:
        account = make_account(db)
        service = PlanService(db, account, DemoLoader(), chat_id="just-deleted-chat")
        with pytest.raises(PlanError) as error:
            service.view("s5")
        assert error.value.status == 404


def test_a_click_is_one_action_frame_and_never_calls_the_model(signed_in, client, v2, monkeypatch):
    async def forbidden(*a, **k):
        raise AssertionError("a click must not reach the model")
        yield

    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(assistant_v2=True, openrouter_key="k"))
    monkeypatch.setattr(llm, "stream_chat", forbidden)
    frames = raw_turn(client, new_chat(client), {
        "term_id": "s5", "action": {"question_id": "choose_elective:INF3XX", "option_ids": ["INF361"]}})
    assert [f["event"] for f in frames] == ["plan", "delta", "question", "done"]
    assert "INF361" in frames[1]["data"]["text"] and frames[2]["data"]["ref"] == "HUM3XX"


def test_the_greeting_is_an_action_too(signed_in, client, v2):
    frames = raw_turn(client, new_chat(client), {"term_id": "s5", "action": {"question_id": "greeting"}})
    assert [f["event"] for f in frames] == ["plan", "delta", "question", "done"]


@pytest.mark.parametrize("body", [
    {"term_id": "s5"},
    {"term_id": "s5", "text": "hi", "action": {"question_id": "greeting"}},
    {"text": "hi"},
    {"term_id": "s99", "text": "hi"},
    {"term_id": "s5", "text": ""},
])
def test_a_frame_that_is_not_a_send_message_v2_is_an_invalid_error(signed_in, client, v2, body):
    with client.websocket_connect(f"/api/chats/{new_chat(client)}/ws") as ws:
        ws.send_json({})
        assert ws.receive_json()["event"] == "ready"
        ws.send_json(body)
        assert ws.receive_json()["data"]["error"] == "invalid"


def test_the_chat_is_read_back_with_term_plan_version_and_cards(signed_in, client, v2):
    chat_id = new_chat(client)
    raw_turn(client, chat_id, {"term_id": "s5", "text": "who am i"})
    raw_turn(client, chat_id, {"term_id": "s5", "text": "remove INF351"})
    chat = client.get(f"/api/chats/{chat_id}").json()
    answers = [m for m in chat["messages"] if m["role"] == "assistant"]
    assert [m["term_id"] for m in chat["messages"]] == ["s5"] * 4
    assert answers[0]["cards"][0]["kind"] == "record" and answers[0]["plan_version"] == 0
    assert answers[1]["question"]["purpose"] == "confirm"
    assert chat["variants"] == [] and chat["saved"] is None


def test_a_chat_made_by_the_v1_agent_still_reads_with_the_flag_on(signed_in, client, monkeypatch):
    chat_id = new_chat(client)
    ws_turn(client, chat_id, {"text": "hi"})
    monkeypatch.setattr(chats, "settings", lambda: Settings(assistant_v2=True))
    chat = client.get(f"/api/chats/{chat_id}")
    assert chat.status_code == 200 and chat.json()["messages"][-1]["role"] == "assistant"


def test_disconnecting_cancels_the_model_call_and_keeps_only_the_user_message(signed_in, client, v2, monkeypatch):
    state = {"cancelled": False, "asleep": False, "rounds": 0}

    async def slow(messages, tools, session_id=None, **kw):
        state["rounds"] += 1
        if state["rounds"] == 1:  # a round that ends in a tool call sends nothing but the tool's trace
            yield {"type": "tool_calls", "calls": [{"id": "c1", "name": "get_academic_record", "arguments": "{}"}]}
            return
        state["asleep"] = True
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise

    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(assistant_v2=True, openrouter_key="k"))
    monkeypatch.setattr(llm, "stream_chat", slow)
    chat_id = new_chat(client)
    with client.websocket_connect(f"/api/chats/{chat_id}/ws") as ws:
        ws.send_json({"term_id": "s5", "text": "hello there"})
        frame = ws.receive_json()
        assert (frame["event"], frame["data"]["name"], frame["seq"]) == ("tool", "get_academic_record", 1)
        for _ in range(100):  # the second round is the one that hangs
            if state["asleep"]:
                break
            time.sleep(0.05)
        assert state["asleep"]
    assert state["cancelled"]
    messages = client.get(f"/api/chats/{chat_id}").json()["messages"]
    assert [(m["role"], m["text"]) for m in messages] == [("user", "hello there")]


def test_a_signed_out_socket_is_refused_like_in_v1(signed_in, client, v2):
    from fastapi.testclient import TestClient

    from bytan.main import app
    chat_id = new_chat(client)
    assert raw_turn(TestClient(app), chat_id, {"term_id": "s5", "text": "hi"})[0]["data"]["error"] == "unauthenticated"


def test_a_foreign_origin_is_refused_with_the_flag_on_too(signed_in, client, v2):
    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect(f"/api/chats/{new_chat(client)}/ws", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()
    assert closed.value.code == 1008


def test_the_sidebar_line_of_a_chat_names_the_term_and_the_credits(signed_in, client, v2):
    chat_id = new_chat(client)
    raw_turn(client, chat_id, {"term_id": "s5", "action": {"question_id": "greeting"}})
    assert client.get("/api/chats").json()[0]["meta"] == "Fall 2027 · Semester 5 · 14 cr"


def test_send_failure_closes_the_model_client_before_returning(monkeypatch):
    from bytan.assistant.contract import SendMessageV2
    from tests.assistant_v2 import make_chat, make_env, scripted

    closed = []

    @asynccontextmanager
    async def provider():
        try:
            yield scripted({"calls": [{"name": "get_academic_record", "arguments": {}}]})
        finally:
            closed.append(True)

    class Disconnected:
        async def send_text(self, frame):
            raise WebSocketDisconnect()

    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(openrouter_key="test"))
    monkeypatch.setattr(llm, "turn_provider", provider)

    async def send(db):
        env = make_env(db)
        frames = turn_v2.run_turn_v2(env, make_chat(db, env), SendMessageV2(term_id="s5", text="my record"))
        with pytest.raises(WebSocketDisconnect):
            await chats._pump_v2(Disconnected(), frames)
        assert closed == [True]

    with SessionLocal() as db:
        asyncio.run(send(db))
