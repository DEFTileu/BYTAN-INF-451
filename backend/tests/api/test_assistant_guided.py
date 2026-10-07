"""Complete guided conversations survive reloads without applying proposed schedules."""

import json
import uuid

import pytest

from app.api.dependencies.data_source import get_data_repository
from app.main import app
from tests.api.test_assistant_conversations import BASE, create_chat


def turn(client, chat, **values):
    response = client.post(
        f"{BASE}/{chat['id']}/turns/stream",
        json={"request_id": str(uuid.uuid4()), "revision": chat["revision"], **values},
    )
    assert response.status_code == 200, response.text
    events = [
        json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")
    ]
    assert events[-1]["event"] == "result", events
    saved = client.get(f"{BASE}/{chat['id']}").json()
    return saved, events[-1]["result"]


def answer(client, chat, result, selected=(), other=None):
    return turn(
        client,
        chat,
        answer={
            "question_id": result["question"]["id"],
            "selected": list(selected),
            "other": other,
        },
    )


def test_greeting_question_course_preferences_preview_and_explicit_apply(client):
    chat, draft = create_chat(client, "guided-complete@example.com")
    chat, result = turn(client, chat, action="start", language="ru")
    assert result["is_greeting"]
    assert "Привет" in result["reply"]
    assert "демо" in result["reply"]
    assert result["student_context"]["source"] == "fixture"
    assert result["tools_called"] == ["get_student_context", "ask_question"]
    assert chat["turns"][0]["action"] == "start"
    assert chat["turns"][0]["message"] == ""
    assert result["question"]["stage"] == "goal"

    chat, result = answer(client, chat, result, ["build_timetable"])
    assert result["question"]["stage"] == "courses"
    assert {option["id"] for option in result["question"]["options"]} == {
        "INF271",
        "INF351",
        "INF372",
        "MAT271",
    }
    chat, result = answer(client, chat, result, ["INF351", "INF372"])
    assert result["question"]["stage"] == "preferences"
    assert result["flow"]["selected_course_codes"] == ["INF351", "INF372"]
    chat, result = answer(client, chat, result, ["after_10", "friday_free"])
    assert result["flow"]["stage"] == "complete"
    assert "question" not in result
    assert result["timetables"]["found"]
    assert result["preferences"]["earliest_start"] == "10:00:00"
    assert result["preferences"]["preferred_free_days"] == ["friday"]
    assert "канву" in result["reply"]
    assert "build_timetable" in result["tools_called"]
    assert chat["turns"][-1]["answer"]["selected"] == ["after_10", "friday_free"]
    untouched = client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()
    assert untouched["revision"] == draft["revision"]
    assert untouched["course_codes"] == []
    assert untouched["section_ids"] == []

    variant = result["timetables"]["timetables"][0]
    applied = client.patch(
        f"/api/v1/assistant/drafts/{draft['id']}",
        json={
            "revision": untouched["revision"],
            "course_codes": result["course_codes"],
            "section_ids": [section["id"] for section in variant["sections"]],
            "preferences": result["preferences"],
        },
    )
    assert applied.status_code == 200, applied.text
    assert not applied.json()["validation"]["conflicts"]
    assert applied.json()["revision"] == untouched["revision"] + 1


@pytest.mark.parametrize(
    "message,language",
    [
        ("собери мне расп", "ru"),
        ("Маған кесте құрастыр", "kk"),
        ("Build me a schedule", "en"),
    ],
)
def test_natural_schedule_request_skips_goal_and_keeps_language(client, message, language):
    chat, _ = create_chat(client, f"guided-{language}@example.com")
    chat, result = turn(client, chat, message=message)
    assert result["intent"] == "build_timetable"
    assert result["status"] == "ok"
    assert result["question"]["stage"] == "courses"
    assert result["flow"]["language"] == language
    assert result.get("eligible") is None
    assert "get_study_courses" in result["tools_called"]
    assert "check_eligibility" not in result["tools_called"]


def test_questions_replay_after_reload_and_reject_forged_or_stale_answers(client):
    chat, _ = create_chat(client, "guided-retry@example.com")
    request_id = str(uuid.uuid4())
    payload = {"action": "start", "language": "en", "request_id": request_id, "revision": 1}
    path = f"{BASE}/{chat['id']}/turns/stream"
    first = client.post(path, json=payload)
    chat = client.get(f"{BASE}/{chat['id']}").json()
    question = chat["turns"][-1]["result"]["question"]

    def unavailable():
        raise AssertionError("Reading history must not call SDU")

    app.dependency_overrides[get_data_repository] = unavailable
    try:
        reloaded = client.get(f"{BASE}/{chat['id']}").json()
        assert reloaded["turns"][-1]["result"]["question"] == question
    finally:
        app.dependency_overrides.pop(get_data_repository)
    replay = client.post(path, json=payload)
    assert replay.status_code == 200
    assert replay.text.count("event: result") == first.text.count("event: result") == 1
    assert question["id"] in replay.text
    assert len(client.get(f"{BASE}/{chat['id']}").json()["turns"]) == 1

    bad = {
        "revision": chat["revision"],
        "request_id": str(uuid.uuid4()),
        "answer": {"question_id": question["id"], "selected": ["invented_choice"]},
    }
    invalid = client.post(path, json=bad)
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "validation_error"
    assert client.get(f"{BASE}/{chat['id']}").json()["revision"] == chat["revision"]
    bad["answer"]["question_id"] = uuid.uuid4().hex
    assert client.post(path, json=bad).status_code == 409
    assert client.get(f"{BASE}/{chat['id']}").json()["revision"] == chat["revision"]

    chat, result = answer(client, chat, chat["turns"][-1]["result"], ["build_timetable"])
    assert result["question"]["id"] != question["id"]
    bad["revision"] = chat["revision"]
    bad["answer"] = {"question_id": question["id"], "selected": ["build_timetable"]}
    assert client.post(path, json=bad).status_code == 409


def test_custom_unknown_course_recovers_and_navigation_preserves_selection(client):
    chat, draft = create_chat(client, "guided-custom@example.com")
    chat, result = turn(client, chat, message="собери мне расп")
    chat, result = answer(client, chat, result, other="XYZ999")
    assert result["question"]["stage"] == "courses"
    assert result["status"] == "ok"
    assert not result["flow"]["selected_course_codes"]
    chat, result = answer(client, chat, result, other="INF271")
    assert result["question"]["stage"] == "preferences"
    chat, result = turn(client, chat, action="change_courses")
    assert result["flow"]["selected_course_codes"] == ["INF271"]
    chat, result = answer(client, chat, result, ["INF351"])
    chat, result = answer(client, chat, result, [])
    assert result["timetables"]["found"]
    assert result["course_codes"] == ["INF351"]
    chat, result = turn(client, chat, action="change_preferences")
    assert result["question"]["stage"] == "preferences"
    assert result["flow"]["selected_course_codes"] == ["INF351"]
    assert not client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()["section_ids"]


def test_different_structured_answer_cannot_reuse_completed_request_id(client):
    chat, _ = create_chat(client, "guided-answer-id@example.com")
    chat, result = turn(client, chat, action="start")
    payload = {
        "revision": chat["revision"],
        "request_id": str(uuid.uuid4()),
        "answer": {"question_id": result["question"]["id"], "selected": ["build_timetable"]},
    }
    path = f"{BASE}/{chat['id']}/turns/stream"
    assert client.post(path, json=payload).status_code == 200
    assert client.post(path, json=payload).status_code == 200
    payload["answer"]["selected"] = ["list_courses"]
    assert client.post(path, json=payload).status_code == 409
