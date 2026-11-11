"""Owned durable conversations, retry replay and server-authoritative context."""

import json
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies.data_source import get_data_repository
from app.api.dependencies.services import get_assistant_service
from app.main import app
from app.models.assistant_conversation import AssistantConversationModel, AssistantTurnModel
from tests.api.test_assistant_drafts import login

BASE = "/api/v1/assistant/conversations"


def create_chat(client, email, **values):
    login(client, email)
    draft = client.post("/api/v1/assistant/drafts", json={"title": "Private plan", **values}).json()
    response = client.post(BASE, json={"draft_id": draft["id"]})
    assert response.status_code == 201, response.text
    return response.json(), draft


def send(client, chat, message, request_id=None, revision=None):
    response = client.post(
        f"{BASE}/{chat['id']}/turns/stream",
        json={
            "message": message,
            "request_id": request_id or str(uuid.uuid4()),
            "revision": revision or chat["revision"],
        },
    )
    if response.status_code != 200:
        return response, []
    return response, [
        json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")
    ]


def test_authenticated_history_reload_and_idempotent_final_result(client):
    assert client.get(BASE).status_code == 401
    chat, draft = create_chat(client, "conversation-replay@example.com")
    request_id = str(uuid.uuid4())
    response, events = send(client, chat, "Show sections INF271", request_id)
    assert response.status_code == 200
    assert events[-1]["result"]["section_details"]
    saved = client.get(f"{BASE}/{chat['id']}").json()
    assert saved["draft_id"] == draft["id"]
    assert saved["revision"] == 2
    assert saved["turns"][0]["message"] == "Show sections INF271"
    assert saved["turns"][0]["status"] == "completed"
    assert saved["turns"][0]["draft_revision"] == draft["revision"]

    class NeverCalled:
        def chat(self, *args, **kwargs):
            raise AssertionError("A saved result must be replayed without executing a tool")

    app.dependency_overrides[get_assistant_service] = lambda: NeverCalled()
    try:
        _, replay = send(client, chat, "Show sections INF271", request_id)
    finally:
        app.dependency_overrides.pop(get_assistant_service)
    assert replay == [{"event": "result", "result": events[-1]["result"]}]
    assert len(client.get(f"{BASE}/{chat['id']}").json()["turns"]) == 1
    assert send(client, chat, "different", request_id)[0].status_code == 409
    assert send(client, chat, "New message", revision=1)[0].status_code == 409
    assert client.post(BASE, json={"draft_id": draft["id"]}).json()["id"] == chat["id"]


def test_followup_target_override_unknown_and_preferences_are_durable(client):
    chat, draft = create_chat(client, "conversation-context@example.com", course_codes=["INF271"])

    def turn(message):
        nonlocal chat
        _, events = send(client, chat, message)
        chat = client.get(f"{BASE}/{chat['id']}").json()
        return events[-1]["result"]

    assert turn("Show sections INF351")["course_codes"] == ["INF351"]
    assert turn("Show quotas")["course_codes"] == ["INF351"]
    assert turn("Show sections INF271")["course_codes"] == ["INF271"]
    assert turn("Show sections XYZ999")["status"] == "insufficient_data"
    # Unknown explicit codes never reuse the earlier conversational target.
    assert not chat["turns"][-1]["result"]["course_codes"]
    first = turn("Build timetable, no classes before 10:00")
    assert first["preferences"]["earliest_start"] == "10:00:00"
    second = turn("Build timetable with Friday free")
    assert second["preferences"]["earliest_start"] == "10:00:00"
    assert "friday" in second["preferences"]["preferred_free_days"]
    # Suggestions never silently apply preferences or sections to the saved plan.
    current = client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()
    assert current["preferences"]["earliest_start"] is None
    assert not current["section_ids"]
    note_saved = client.patch(
        f"/api/v1/assistant/drafts/{draft['id']}",
        json={"revision": current["revision"], "note": "A saved note"},
    ).json()
    still = turn("Build timetable")
    assert still["preferences"]["earliest_start"] == "10:00:00"
    assert "friday" in still["preferences"]["preferred_free_days"]
    updated = client.patch(
        f"/api/v1/assistant/drafts/{draft['id']}",
        json={"revision": note_saved["revision"], "preferences": {"latest_end": "16:00"}},
    )
    assert updated.status_code == 200
    third = turn("Build timetable")
    assert third["preferences"].get("earliest_start") is None
    assert third["preferences"]["latest_end"] == "16:00:00"


def test_private_history_does_not_need_live_data_and_foreign_account_is_hidden(client):
    chat, draft = create_chat(client, "conversation-owner@example.com")
    send(client, chat, "Show sections INF271")

    def unavailable():
        raise AssertionError("History must not call the upstream data source")

    app.dependency_overrides[get_data_repository] = unavailable
    try:
        assert client.get(BASE).status_code == 200
        assert client.get(f"{BASE}/{chat['id']}").status_code == 200
    finally:
        app.dependency_overrides.pop(get_data_repository)
    client.cookies.clear()
    login(client, "conversation-intruder@example.com")
    assert not client.get(BASE).json()["items"]
    assert client.get(f"{BASE}/{chat['id']}").status_code == 404
    assert client.delete(f"{BASE}/{chat['id']}").status_code == 404
    assert client.post(BASE, json={"draft_id": draft["id"]}).status_code == 404
    assert send(client, chat, "Show sections INF271")[0].status_code == 404


def test_rename_chat_is_private_revisioned_and_does_not_rename_plan(client):
    chat, draft = create_chat(client, "rename-owner@example.com")
    path = f"{BASE}/{chat['id']}"
    response = client.patch(path, json={"revision": chat["revision"], "title": "  New chat name  "})
    assert response.status_code == 200
    renamed = response.json()
    assert renamed["title"] == "New chat name"
    assert renamed["revision"] == chat["revision"] + 1
    assert client.get(path).json()["title"] == renamed["title"]
    assert client.get(BASE).json()["items"][0]["title"] == renamed["title"]
    assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()["title"] == draft["title"]
    stale = client.patch(path, json={"revision": chat["revision"], "title": "Stale name"})
    assert stale.status_code == 409
    assert stale.json()["error"]["details"]["reason"] == "stale_revision"
    assert client.get(path).json()["title"] == renamed["title"]
    assert send(client, renamed, "Show sections INF271")[0].status_code == 200

    client.cookies.clear()
    login(client, "rename-intruder@example.com")
    assert (
        client.patch(path, json={"revision": renamed["revision"], "title": "Mine"}).status_code
        == 404
    )
    client.cookies.clear()
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "rename-owner@example.com", "password": "correct-horse"},
        ).status_code
        == 200
    )
    assert client.delete(path).status_code == 204
    assert client.patch(path, json={"revision": 4, "title": "Gone"}).status_code == 404


def test_rename_chat_rejects_invalid_titles(client):
    chat, _ = create_chat(client, "rename-validation@example.com")
    path = f"{BASE}/{chat['id']}"
    for title in ("", "   ", "x" * 101):
        response = client.patch(path, json={"revision": 1, "title": title})
        assert response.status_code == 422
        assert response.json()["detail"]
    assert (
        client.patch(
            path, json={"revision": 1, "title": "Name", "draft_id": chat["draft_id"]}
        ).status_code
        == 422
    )
    assert client.get(path).json()["revision"] == 1


def test_failed_turn_keeps_text_can_retry_and_hides_private_exception(client):
    chat, _ = create_chat(client, "conversation-failure@example.com")

    class FailedAssistant:
        def chat(self, *args, **kwargs):
            raise RuntimeError("secret-student-data")

    app.dependency_overrides[get_assistant_service] = lambda: FailedAssistant()
    request_id = str(uuid.uuid4())
    try:
        response, events = send(client, chat, "Show sections INF271", request_id)
    finally:
        app.dependency_overrides.pop(get_assistant_service)
    assert events[-1]["event"] == "error"
    assert "secret" not in response.text
    saved = client.get(f"{BASE}/{chat['id']}").json()
    assert saved["turns"][0]["status"] == "failed"
    _, events = send(client, saved, "Show sections INF271", request_id)
    assert events[-1]["event"] == "result"
    assert len(client.get(f"{BASE}/{chat['id']}").json()["turns"]) == 1


def test_history_pagination_and_delete_preserve_the_plan(client):
    chat, draft = create_chat(client, "conversation-pages@example.com")
    for _ in range(3):
        send(client, chat, "List courses")
        chat = client.get(f"{BASE}/{chat['id']}").json()
    page = client.get(f"{BASE}/{chat['id']}?limit=2").json()
    assert [turn["sequence"] for turn in page["turns"]] == [3, 4]
    older = client.get(f"{BASE}/{chat['id']}?limit=2&before={page['next_before']}").json()
    assert [turn["sequence"] for turn in older["turns"]] == [2]
    assert older["next_before"] is None
    assert client.delete(f"{BASE}/{chat['id']}").status_code == 204
    assert client.get(f"{BASE}/{chat['id']}").status_code == 404
    assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").status_code == 200


def test_fresh_plans_create_independent_chats_and_creation_retries_reuse_each_chat(client):
    first, first_draft = create_chat(client, "new-chats@example.com")
    send(client, first, "Show sections INF271")
    second_draft = client.post("/api/v1/assistant/drafts", json={"title": "Second plan"}).json()
    second = client.post(BASE, json={"draft_id": second_draft["id"]}).json()
    assert second["id"] != first["id"]
    assert second["draft_id"] != first_draft["id"]
    assert client.get(f"{BASE}/{second['id']}").json()["turns"] == []
    assert len(client.get(f"{BASE}/{first['id']}").json()["turns"]) == 1
    for chat in (first, second):
        assert client.post(BASE, json={"draft_id": chat["draft_id"]}).json()["id"] == chat["id"]


def test_delete_hides_chat_but_retains_history_and_plan(client, test_db_engine):
    chat, draft = create_chat(client, "soft-delete-owner@example.com")
    send(client, chat, "Show sections INF271")
    assert len(client.get(f"{BASE}/{chat['id']}").json()["turns"]) == 1
    assert client.delete(f"{BASE}/{chat['id']}").status_code == 204
    assert client.delete(f"{BASE}/{chat['id']}").status_code == 404
    assert client.get(f"{BASE}/{chat['id']}").status_code == 404
    assert all(row["id"] != chat["id"] for row in client.get(BASE).json()["items"])
    assert client.get(f"{BASE}/deleted").status_code == 404
    assert send(client, chat, "Show sections INF351")[0].status_code == 404
    assert client.post(f"{BASE}/{chat['id']}/restore").status_code == 404
    with Session(test_db_engine) as session:
        archived = session.scalar(
            select(AssistantConversationModel).where(AssistantConversationModel.id == chat["id"])
        )
        assert archived is not None
        assert archived.deleted_at is not None
        assert (
            session.scalar(
                select(AssistantTurnModel).where(AssistantTurnModel.conversation_id == chat["id"])
            )
            is not None
        )
    recreate = client.post(BASE, json={"draft_id": draft["id"]})
    assert recreate.status_code == 201
    replacement = recreate.json()
    assert replacement["id"] != chat["id"]
    assert replacement["revision"] == 1
    assert client.get(f"{BASE}/{replacement['id']}").json()["turns"] == []
    assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json() == draft
    with Session(test_db_engine) as session:
        archived = session.scalar(
            select(AssistantConversationModel).where(AssistantConversationModel.id == chat["id"])
        )
        assert archived is not None
        assert archived.deleted_at is not None

    client.cookies.clear()
    login(client, "soft-delete-intruder@example.com")
    assert client.post(f"{BASE}/{chat['id']}/restore").status_code == 404
    assert client.delete(f"{BASE}/{replacement['id']}").status_code == 404


def test_deleted_chats_have_no_list_or_restore_api(client):
    assert client.get(f"{BASE}/deleted").status_code == 401
    chat, _ = create_chat(client, "deleted-list-owner@example.com")
    assert client.delete(f"{BASE}/{chat['id']}").status_code == 204
    assert client.get(f"{BASE}/deleted").status_code == 404
    assert client.post(f"{BASE}/{chat['id']}/restore").status_code == 404
    paths = app.openapi()["paths"]
    assert f"{BASE}/deleted" not in paths
    assert f"{BASE}/{{conversation_id}}/restore" not in paths


def test_turn_contract_rejects_forged_client_context(client):
    chat, _ = create_chat(client, "conversation-validation@example.com")
    path = f"{BASE}/{chat['id']}/turns/stream"
    payload = {
        "revision": 1,
        "request_id": str(uuid.uuid4()),
        "message": "Show quotas",
        "course_codes": ["FAKE"],
    }
    assert client.post(path, json=payload).status_code == 422
    payload.pop("course_codes")
    payload["message"] = " "
    assert client.post(path, json=payload).status_code == 422
    assert client.get(f"{BASE}/{chat['id']}?limit=1000").status_code == 422


def _save_profile(client, **values):
    response = client.put("/api/v1/account/preferences", json=values)
    assert response.status_code == 200, response.text


def _first_result(client, chat, message):
    _, events = send(client, chat, message)
    return events[-1]["result"]


def test_saved_profile_is_the_chat_default_when_nothing_else_carries_preferences(client):
    chat, draft = create_chat(
        client, "conversation-profile-default@example.com", course_codes=["INF271"]
    )
    _save_profile(
        client,
        earliest_start="10:00",
        latest_end="17:00",
        preferred_free_days=["friday"],
        preferred_instructors=["A. Serik"],
    )

    result = _first_result(client, chat, "Build timetable")

    assert result["preferences"]["earliest_start"] == "10:00:00"
    assert result["preferences"]["latest_end"] == "17:00:00"
    assert result["preferences"]["preferred_free_days"] == ["friday"]
    assert result["preferences"]["preferred_instructors"] == ["A. Serik"]
    assert result["preferences"]["required_free_days"] == []
    # The profile is a default for the chat; it is never copied onto the saved plan.
    assert (
        client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()["preferences"][
            "earliest_start"
        ]
        is None
    )


def test_preferences_said_in_the_chat_override_the_saved_profile(client):
    chat, _ = create_chat(
        client, "conversation-profile-override@example.com", course_codes=["INF271"]
    )
    _save_profile(client, earliest_start="10:00", preferred_free_days=["friday"])

    result = _first_result(client, chat, "Build timetable, no classes before 11:00")

    assert result["preferences"]["earliest_start"] == "11:00:00"
    # Whatever the chat did not mention keeps the profile value.
    assert result["preferences"]["preferred_free_days"] == ["friday"]


def test_draft_preferences_win_over_the_saved_profile(client):
    chat, draft = create_chat(
        client, "conversation-profile-draft@example.com", course_codes=["INF271"]
    )
    _save_profile(client, earliest_start="10:00", preferred_free_days=["friday"])
    saved = client.patch(
        f"/api/v1/assistant/drafts/{draft['id']}",
        json={"revision": draft["revision"], "preferences": {"latest_end": "16:00"}},
    )
    assert saved.status_code == 200

    result = _first_result(client, client.get(f"{BASE}/{chat['id']}").json(), "Build timetable")

    assert result["preferences"]["latest_end"] == "16:00:00"
    assert result["preferences"].get("earliest_start") is None
    assert result["preferences"]["preferred_free_days"] == []


def test_without_a_saved_profile_the_chat_preferences_are_unchanged(client):
    chat, _ = create_chat(client, "conversation-profile-none@example.com", course_codes=["INF271"])

    result = _first_result(client, chat, "Build timetable")

    assert result["preferences"].get("earliest_start") is None
    assert result["preferences"].get("latest_end") is None
    assert result["preferences"]["preferred_free_days"] == []
    assert result["preferences"]["preferred_instructors"] == []


def test_profile_default_is_fixed_for_the_chat_after_its_first_turn(client):
    chat, _ = create_chat(
        client, "conversation-profile-sticky@example.com", course_codes=["INF271"]
    )
    _save_profile(client, earliest_start="10:00")
    first = _first_result(client, chat, "Build timetable")
    _save_profile(client, earliest_start="08:00")

    second = _first_result(client, client.get(f"{BASE}/{chat['id']}").json(), "Build timetable")

    assert first["preferences"]["earliest_start"] == "10:00:00"
    assert second["preferences"]["earliest_start"] == "10:00:00"
