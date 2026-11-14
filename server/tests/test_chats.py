"""Chat CRUD, account scoping, and saving a built variant."""

import pytest
from fastapi.testclient import TestClient

from bytan.assistant import agent
from bytan.config import Settings
from bytan.main import app
from tests.conftest import ws_turn


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.setattr(agent, "settings", lambda: Settings(openrouter_key=""))


def other_account(email: str = "other@example.com") -> TestClient:
    other = TestClient(app)
    assert other.post("/api/auth/register", json={"email": email, "password": "password123"}).status_code == 200
    return other


def test_requires_sign_in(client):
    response = client.get("/api/chats")
    assert response.status_code == 401
    assert response.json()["error"]


def test_chat_crud(signed_in, client):
    created = client.post("/api/chats", json={"title": "Plans"})
    assert created.status_code == 201
    chat = created.json()
    assert chat["title"] == "Plans" and chat["messages"] == [] and chat["variants"] == [] and chat["saved"] is None

    assert [c["id"] for c in client.get("/api/chats").json()] == [chat["id"]]

    renamed = client.patch(f"/api/chats/{chat['id']}", json={"title": "Spring"})
    assert renamed.status_code == 200 and renamed.json()["title"] == "Spring"
    assert client.get(f"/api/chats/{chat['id']}").json()["title"] == "Spring"

    assert client.delete(f"/api/chats/{chat['id']}").status_code == 204
    missing = client.get(f"/api/chats/{chat['id']}")
    assert missing.status_code == 404 and missing.json()["error"] == "not_found"


def test_list_is_newest_first(signed_in, client):
    first = client.post("/api/chats", json={"title": "first"}).json()
    second = client.post("/api/chats", json={"title": "second"}).json()
    ws_turn(client, first["id"], {"text": "hello"})
    assert [c["id"] for c in client.get("/api/chats").json()] == [first["id"], second["id"]]


def test_another_account_gets_404(signed_in, client):
    chat = client.post("/api/chats", json={}).json()
    other = other_account()
    assert other.get(f"/api/chats/{chat['id']}").status_code == 404
    assert other.patch(f"/api/chats/{chat['id']}", json={"title": "x"}).status_code == 404
    assert other.delete(f"/api/chats/{chat['id']}").status_code == 404
    assert ws_turn(other, chat["id"], {"text": "hi"})[0][1]["error"] == "not_found"
    assert other.put(f"/api/chats/{chat['id']}/plan", json={"variant_id": "A"}).status_code == 404
    assert other.get("/api/chats").json() == []


def test_save_plan_stores_built_variant(signed_in, client):
    chat = client.post("/api/chats", json={}).json()
    ws_turn(client, chat["id"], {"text": "Build a conflict-free timetable"})

    saved = client.put(f"/api/chats/{chat['id']}/plan", json={"variant_id": "A"})
    assert saved.status_code == 200
    body = saved.json()
    assert body["variant"]["id"] == "A" and body["saved_at"]
    assert client.get(f"/api/chats/{chat['id']}").json()["saved"]["variant"]["id"] == "A"


def test_save_unknown_variant_is_404(signed_in, client):
    chat = client.post("/api/chats", json={}).json()
    response = client.put(f"/api/chats/{chat['id']}/plan", json={"variant_id": "Z"})
    assert response.status_code == 404 and response.json()["error"] == "not_found"


def test_non_sdu_account_can_build_and_save_demo_timetable(client):
    response = client.post("/api/auth/register", json={"email": "demo@example.com", "password": "password123"})
    assert response.status_code == 200
    chat = client.post("/api/chats", json={}).json()
    ws_turn(client, chat["id"], {"text": "Build a conflict-free timetable"})
    saved = client.put(f"/api/chats/{chat['id']}/plan", json={"variant_id": "A"})
    assert saved.status_code == 200
    assert client.get(f"/api/chats/{chat['id']}").json()["saved"]["variant"]["id"] == "A"
    assert client.post("/api/auth/logout").status_code == 204
    assert client.post("/api/auth/login", json={"email": "demo@example.com", "password": "password123"}).status_code == 200
    assert client.get(f"/api/chats/{chat['id']}").json()["saved"]["variant"]["id"] == "A"
