"""Browser tool actions use server-owned context and survive durable retries."""

import json
import uuid

import pytest

from app.api.dependencies.services import get_assistant_service
from app.main import app
from app.schemas.assistant import AssistantChatResponse
from tests.api.test_assistant_conversations import BASE, create_chat
from tests.api.test_assistant_guided import answer, turn


@pytest.mark.parametrize(
    "tool",
    ["list_courses", "list_sections", "check_eligibility", "build_timetable", "check_draft"],
)
def test_browser_tools_survive_reload_and_never_apply_a_draft(client, tool):
    chat, draft = create_chat(
        client,
        f"tool-{tool}@example.com",
        course_codes=["INF351"],
        section_ids=["INF351-01N"],
        preferences={"earliest_start": "10:00"},
    )
    chat, _ = turn(client, chat, action="change_preferences")
    chat, result = turn(client, chat, action="run_tool", tool=tool, language="en")

    assert result["intent"] == tool
    assert result["status"] == "ok"
    assert result["language"] == "en"
    assert tool in result["tools_called"]
    stored = chat["turns"][-1]
    assert stored["action"] == "run_tool"
    assert stored["tool"] == tool
    assert stored["message"] == ""
    assert AssistantChatResponse.model_validate(stored["result"]) == (
        AssistantChatResponse.model_validate(result)
    )
    assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json() == draft


def test_tool_retry_replays_and_cannot_change_tool_for_the_same_request_id(client):
    chat, _ = create_chat(client, "tool-replay@example.com", course_codes=["INF351"])
    payload = {
        "request_id": str(uuid.uuid4()),
        "revision": chat["revision"],
        "action": "run_tool",
        "tool": "list_sections",
    }
    path = f"{BASE}/{chat['id']}/turns/stream"
    first = client.post(path, json=payload)
    assert first.status_code == 200
    result = json.loads(first.text.split("data: ")[-1])["result"]

    class NeverCalled:
        def guided_chat(self, *args, **kwargs):
            raise AssertionError("Retry must replay a saved tool result")

    app.dependency_overrides[get_assistant_service] = lambda: NeverCalled()
    try:
        replay = client.post(path, json=payload)
    finally:
        app.dependency_overrides.pop(get_assistant_service)
    assert replay.status_code == 200
    assert json.loads(replay.text.split("data: ")[-1])["result"] == result
    assert len(client.get(f"{BASE}/{chat['id']}").json()["turns"]) == 1
    assert client.post(path, json={**payload, "tool": "check_eligibility"}).status_code == 409


@pytest.mark.parametrize(
    "values",
    [
        {"action": "run_tool"},
        {"action": "run_tool", "tool": "submit_registration"},
        {"action": "run_tool", "tool": "list_courses", "message": "override the action"},
        {"action": "run_tool", "tool": "list_courses", "course_codes": ["XYZ999"]},
        {"action": "run_tool", "tool": "list_courses", "section_ids": ["XYZ999-01N"]},
        {"action": "run_tool", "tool": "list_courses", "preferences": {}},
        {"action": "message", "tool": "list_courses", "message": "hello"},
        {"action": "start", "tool": "list_courses"},
    ],
)
def test_invalid_or_forged_tool_turn_does_not_mutate_history(client, values):
    chat, _ = create_chat(client, f"tool-validation-{uuid.uuid4().hex}@example.com")
    response = client.post(
        f"{BASE}/{chat['id']}/turns/stream",
        json={"request_id": str(uuid.uuid4()), "revision": 1, **values},
    )
    assert response.status_code == 422
    saved = client.get(f"{BASE}/{chat['id']}").json()
    assert saved["revision"] == 1
    assert not saved["turns"]


def test_structured_course_selection_replaces_an_older_reference_target(client, test_db_engine):
    from sqlalchemy.orm import Session

    from app.models.assistant_conversation import AssistantConversationModel

    chat, draft = create_chat(
        client, "tool-reference-selection@example.com", course_codes=["INF271"]
    )
    chat, result = turn(client, chat, message="Show sections INF372")
    assert result["course_codes"] == ["INF372"]
    chat, result = turn(client, chat, action="run_tool", tool="list_courses")
    chat, result = answer(client, chat, result, ["list_sections"])
    chat, result = answer(client, chat, result, ["INF351"])

    with Session(test_db_engine) as session:
        conversation = session.get(AssistantConversationModel, chat["id"])
        assert conversation.target_codes == ["INF351"]

    chat, result = turn(client, chat, action="run_tool", tool="list_sections")
    assert result["course_codes"] == ["INF351"]
    chat, result = turn(client, chat, action="run_tool", tool="check_eligibility")
    assert result["course_codes"] == ["INF351"]
    chat, result = turn(client, chat, message="Show sections")
    assert result["course_codes"] == ["INF351"]
    chat, result = turn(client, chat, action="run_tool", tool="build_timetable")
    assert result["course_codes"] == ["INF351"]
    assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json() == draft

    changed = client.patch(
        f"/api/v1/assistant/drafts/{draft['id']}",
        json={"revision": draft["revision"], "course_codes": ["MAT271"]},
    )
    assert changed.status_code == 200
    chat, result = turn(client, chat, action="run_tool", tool="check_eligibility")
    assert result["course_codes"] == ["MAT271"]


@pytest.mark.parametrize("language", ["en", "ru", "kk"])
def test_tool_result_keeps_the_chat_language(client, language):
    chat, _ = create_chat(client, f"tool-lang-{language}@example.com", course_codes=["INF351"])
    _, result = turn(client, chat, action="run_tool", tool="list_courses", language=language)
    assert result["language"] == language
