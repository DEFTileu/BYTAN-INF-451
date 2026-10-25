"""The real native loop pauses and resumes through owned SSE, storage and replay."""

import uuid

from app.ai.evals.test_native_agent import ask, service, tool
from app.ai.orchestration.provider import ModelResponse, ScriptedProvider
from app.api.dependencies.services import get_assistant_service
from app.main import app
from app.schemas.assistant_questions import AssistantQuestion
from tests.api.test_assistant_conversations import BASE, create_chat, send


def _without_seat_times(value):
    """The tool path drops nulls from its output; stored results keep a null seats_fetched_at."""

    if isinstance(value, dict):
        return {k: _without_seat_times(v) for k, v in value.items() if k != "seats_fetched_at"}
    if isinstance(value, list):
        return [_without_seat_times(v) for v in value]
    return value


def test_native_question_reload_resume_replay_and_second_variant_do_not_save_draft(client):
    provider = ScriptedProvider(
        [
            ask(),
            tool("build_timetable", call_id="build"),
            ModelResponse(text="Done"),
            tool("show_timetable_variant", {"index": 2}, "show"),
            ModelResponse(text="Done"),
        ]
    )
    app.dependency_overrides[get_assistant_service] = lambda: service(provider)
    try:
        chat, draft = create_chat(client, "native-loop@example.com", course_codes=["INF271"])
        question_response, question_events = send(client, chat, "Build with free Friday")
        assert question_response.status_code == 200
        question = question_events[-1]["result"]["question"]
        assert question["purpose"] == "clarification"
        assert len(provider.calls) == 1
        restored = client.get(f"{BASE}/{chat['id']}").json()
        assert restored["turns"][-1]["status"] == "completed"
        assert AssistantQuestion.model_validate(
            restored["turns"][-1]["result"]["question"]
        ) == AssistantQuestion.model_validate(question)
        assert "agent_state" not in restored["turns"][-1]["result"]
        request_id = str(uuid.uuid4())
        payload = {
            "revision": restored["revision"],
            "request_id": request_id,
            "answer": {"question_id": question["id"], "selected": ["required"]},
        }
        response = client.post(f"{BASE}/{chat['id']}/turns/stream", json=payload)
        assert "event: result" in response.text
        calls = len(provider.calls)
        replay = client.post(f"{BASE}/{chat['id']}/turns/stream", json=payload)
        assert replay.status_code == 200
        assert len(provider.calls) == calls
        current = client.get(f"{BASE}/{chat['id']}").json()
        built = current["turns"][-1]["result"]
        assert built["preferences"]["required_free_days"] == ["friday"]
        assert len(built["timetables"]["timetables"]) >= 2
        response, events = send(client, current, "покажи второй вариант")
        assert response.status_code == 200
        assert _without_seat_times(
            events[-1]["result"]["timetables"]["timetables"]
        ) == _without_seat_times([built["timetables"]["timetables"][1]])
        after = client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()
        assert after == draft
        stale = client.post(
            f"{BASE}/{chat['id']}/turns/stream",
            json={**payload, "request_id": str(uuid.uuid4()), "revision": current["revision"] + 1},
        )
        assert stale.status_code == 409
        assert len(provider.calls) == 5
    finally:
        app.dependency_overrides.pop(get_assistant_service, None)


def test_native_russian_text_answer_and_cancel_restore_after_reload(client):
    provider = ScriptedProvider(
        [ask(), tool("build_timetable", call_id="build"), ModelResponse(text="Done")]
    )
    app.dependency_overrides[get_assistant_service] = lambda: service(provider)
    try:
        chat, draft = create_chat(client, "native-text@example.com", course_codes=["INF271"])
        send(client, chat, "Build with free Friday")
        current = client.get(f"{BASE}/{chat['id']}").json()
        response, events = send(client, current, "обязательно")
        assert response.status_code == 200
        assert events[-1]["result"]["preferences"]["required_free_days"] == ["friday"]
        current = client.get(f"{BASE}/{chat['id']}").json()
        response, events = send(client, current, "отмени")
        assert events[-1]["result"].get("question") is None
        assert len(provider.calls) == 3
        assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json() == draft
    finally:
        app.dependency_overrides.pop(get_assistant_service, None)


def test_multitool_schedule_reference_survives_reload_and_read_target_is_preserved(client):
    provider = ScriptedProvider(
        [
            tool("build_timetable"),
            tool("show_timetable_variant", {"index": 2}, "focus"),
            tool("get_course_details", {"course_code": "INF451"}, "details"),
            ModelResponse(text="Done"),
            tool("show_timetable_variant", {"index": 2}, "saved_focus"),
            ModelResponse(text="Done"),
            tool("check_eligibility", {"course_code": "INF451"}, "eligible"),
            ModelResponse(text="Done"),
        ]
    )
    app.dependency_overrides[get_assistant_service] = lambda: service(provider)
    try:
        chat, draft = create_chat(client, "native-snapshot@example.com", course_codes=["INF271"])
        _, events = send(client, chat, "Build timetable and show sections INF451")
        assert events[-1]["result"]["intent"] == "list_sections"
        current = client.get(f"{BASE}/{chat['id']}").json()
        _, events = send(client, current, "show second variant")
        shown = events[-1]["result"]
        assert len(shown["timetables"]["timetables"]) == 1
        assert shown["course_codes"] == ["INF271"]
        current = client.get(f"{BASE}/{chat['id']}").json()
        _, events = send(client, current, "А пререквизиты?")
        assert events[-1]["result"]["course_codes"] == ["INF451"]
        import json

        context = json.loads(provider.calls[6].messages[-1]["content"])
        assert context["read_target_course_codes"] == ["INF451"]
        assert context["selected_course_codes"] == ["INF271"]
        assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json() == draft
    finally:
        app.dependency_overrides.pop(get_assistant_service, None)
