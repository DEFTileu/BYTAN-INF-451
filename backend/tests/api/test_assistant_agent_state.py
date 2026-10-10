"""Owned native questions use completed turns, private state and the same replay identity."""

import json
import uuid
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.schemas.agent_state import (
    AgentContinuationState,
    PendingAgentQuestion,
    QuestionChoice,
)
from app.api.dependencies.services import get_assistant_service
from app.domain.models import Weekday
from app.main import app
from app.models.assistant_conversation import AssistantConversationModel, AssistantTurnModel
from app.schemas.assistant import AssistantChatResponse
from app.schemas.assistant_questions import AskQuestionInput, AssistantQuestion
from tests.api.test_assistant_conversations import BASE, create_chat, send


class QuestionAgent:
    agent_provider = object()

    def __init__(self):
        self.calls = []

    def agent_chat(self, request, **context):
        self.calls.append(context)
        if context["answer"] is not None:
            assert context["state"].pending_question.call_id == "native_question_1"
            state = context["state"].model_copy(
                update={"phase": "ready", "pending_question": None}, deep=True
            )
            state.preferences.required_free_days = [Weekday.FRIDAY]
            return SimpleNamespace(
                response=AssistantChatResponse(
                    intent="build_timetable",
                    status="ok",
                    reply="Answer accepted",
                    preferences=state.preferences,
                ),
                state=state,
            )
        arguments = AskQuestionInput(
            stage="preferences",
            prompt="Must Friday be free?",
            allow_other=False,
            options=[{"id": "required", "title": "Required"}],
        )
        question = AssistantQuestion(id="a" * 32, purpose="clarification", **arguments.model_dump())
        state = AgentContinuationState(
            phase="waiting_for_answer",
            observed_draft_revision=context["draft_revision"],
            selected_course_codes=request.course_codes,
            pending_question=PendingAgentQuestion(
                call_id="native_question_1",
                arguments=arguments,
                question=question,
                choices={
                    "required": QuestionChoice(preferences={"required_free_days": ["friday"]})
                },
            ),
        )
        return SimpleNamespace(
            response=AssistantChatResponse(
                intent="build_timetable",
                status="ok",
                reply=question.prompt,
                question=question,
                tools_called=["ask_question"],
            ),
            state=state,
        )


def answer(client, chat, value="required", request_id=None):
    return client.post(
        f"{BASE}/{chat['id']}/turns/stream",
        json={
            "request_id": request_id or str(uuid.uuid4()),
            "revision": chat["revision"],
            "answer": {"question_id": "a" * 32, "selected": [value]},
        },
    )


def final_result(response):
    return [
        json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")
    ][-1]["result"]


def test_native_question_completed_reload_private_answer_and_replay(client, test_db_engine):
    chat, draft = create_chat(client, "agent-state-owner@example.com", course_codes=["INF271"])
    agent = QuestionAgent()
    app.dependency_overrides[get_assistant_service] = lambda: agent
    try:
        request_id = str(uuid.uuid4())
        _, events = send(client, chat, "Build a timetable with Friday free", request_id)
        visible = events[-1]["result"]
        assert visible["question"]["purpose"] == "clarification"
        assert "native_question_1" not in json.dumps(visible)
        saved = client.get(f"{BASE}/{chat['id']}").json()
        assert saved["turns"][0]["status"] == "completed"
        assert AssistantChatResponse.model_validate(
            saved["turns"][0]["result"]
        ) == AssistantChatResponse.model_validate(visible)
        assert len(agent.calls) == 1
        with Session(test_db_engine) as session:
            row = session.scalar(
                select(AssistantTurnModel).where(AssistantTurnModel.conversation_id == chat["id"])
            )
            assert row.result["agent_state"]["phase"] == "waiting_for_answer"
            assert session.get(AssistantConversationModel, chat["id"]).active_turn_id is None
        _, replay = send(client, chat, "Build a timetable with Friday free", request_id)
        assert replay == [{"event": "result", "result": visible}]
        assert len(agent.calls) == 1
        answer_id = str(uuid.uuid4())
        accepted = answer(client, saved, request_id=answer_id)
        assert final_result(accepted)["preferences"]["required_free_days"] == ["friday"]
        assert len(agent.calls) == 2
        assert final_result(answer(client, saved, request_id=answer_id)) == final_result(accepted)
        assert len(agent.calls) == 2
        current = client.get(f"{BASE}/{chat['id']}").json()
        stale = answer(client, current)
        assert stale.status_code == 409
        assert len(agent.calls) == 2
        assert client.get(f"/api/v1/assistant/drafts/{draft['id']}").json()["revision"] == 1
    finally:
        app.dependency_overrides.pop(get_assistant_service)


def test_invalid_or_stale_plan_answer_does_not_admit_a_turn(client):
    chat, draft = create_chat(client, "agent-stale-plan@example.com", course_codes=["INF271"])
    agent = QuestionAgent()
    app.dependency_overrides[get_assistant_service] = lambda: agent
    try:
        send(client, chat, "Build a schedule")
        saved = client.get(f"{BASE}/{chat['id']}").json()
        assert answer(client, saved, "forged").status_code == 400
        assert client.get(f"{BASE}/{chat['id']}").json()["revision"] == saved["revision"]
        assert (
            client.patch(
                f"/api/v1/assistant/drafts/{draft['id']}",
                json={"revision": draft["revision"], "note": "Changed"},
            ).status_code
            == 200
        )
        stale = answer(client, saved)
        assert stale.status_code == 409
        assert stale.json()["error"]["details"]["reason"] == "stale_question"
        assert client.get(f"{BASE}/{chat['id']}").json()["revision"] == saved["revision"]
        assert len(agent.calls) == 1
    finally:
        app.dependency_overrides.pop(get_assistant_service)


def test_unknown_stored_version_readable_but_cannot_resume(client, test_db_engine):
    chat, _ = create_chat(client, "agent-future-version@example.com")
    agent = QuestionAgent()
    app.dependency_overrides[get_assistant_service] = lambda: agent
    try:
        send(client, chat, "Build a schedule")
        with Session(test_db_engine) as session:
            row = session.scalar(
                select(AssistantTurnModel).where(AssistantTurnModel.conversation_id == chat["id"])
            )
            row.result = {**row.result, "storage_version": 2}
            session.commit()
        saved = client.get(f"{BASE}/{chat['id']}").json()
        assert saved["turns"][0]["result"]["question"]["id"] == "a" * 32
        rejected = answer(client, saved)
        assert rejected.status_code == 409
        assert rejected.json()["error"]["details"]["reason"] == "continuation_unavailable"
        assert len(agent.calls) == 1
    finally:
        app.dependency_overrides.pop(get_assistant_service)
