"""Legacy history, private continuation and future-version recovery remain independent."""

import pytest
from pydantic import ValidationError

from app.ai.schemas.agent_state import (
    AgentContinuationState,
    PendingAgentQuestion,
    QuestionChoice,
    decode_turn_result,
    encode_turn_result,
)
from app.schemas.assistant import AssistantChatResponse
from app.schemas.assistant_questions import AskQuestionInput, AssistantQuestion


def response():
    return AssistantChatResponse(intent="build_timetable", status="ok", reply="Ready")


def state():
    return AgentContinuationState(observed_draft_revision=3)


def pending_state():
    arguments = AskQuestionInput(
        stage="preferences",
        prompt="Must Friday be free?",
        options=[{"id": "required", "title": "Required"}],
        allow_other=False,
    )
    question = AssistantQuestion(id="a" * 32, purpose="clarification", **arguments.model_dump())
    return AgentContinuationState(
        observed_draft_revision=3,
        phase="waiting_for_answer",
        pending_question=PendingAgentQuestion(
            call_id="call_question_1",
            arguments=arguments,
            question=question,
            choices={"required": QuestionChoice(preferences={"required_free_days": ["friday"]})},
        ),
    )


def test_legacy_result_and_missing_purpose_remain_guided():
    legacy = response().model_dump(mode="json")
    legacy["question"] = {
        "id": "a" * 32,
        "stage": "preferences",
        "prompt": "Preferences?",
    }
    decoded = decode_turn_result(legacy)
    assert decoded.response.question.purpose == "guided"
    assert decoded.agent_state is None
    assert not decoded.continuation_unavailable


@pytest.mark.parametrize("continuation", [state(), pending_state()])
def test_typed_state_roundtrip_keeps_public_response_separate(continuation):
    original = response()
    stored = encode_turn_result(original, continuation)
    decoded = decode_turn_result(stored)
    assert decoded.response == original
    assert decoded.agent_state == continuation
    public = decoded.response.model_dump(mode="json")
    assert "agent_state" not in public
    assert "storage_version" not in public
    assert "call_question_1" not in str(public)


@pytest.mark.parametrize("version", [2, "1", None])
def test_unknown_storage_version_displays_response_without_resuming(version):
    decoded = decode_turn_result(
        {
            "storage_version": version,
            "response": response().model_dump(mode="json"),
            "agent_state": {"private": "never exposed"},
        }
    )
    assert decoded.response == response()
    assert decoded.agent_state is None
    assert decoded.continuation_unavailable
    assert "never exposed" not in decoded.response.model_dump_json()


def test_unknown_state_version_does_not_break_visible_history():
    stored = encode_turn_result(response(), state())
    stored["agent_state"]["version"] = 2
    decoded = decode_turn_result(stored)
    assert decoded.response == response()
    assert decoded.agent_state is None
    assert decoded.continuation_unavailable


def test_corrupt_response_has_safe_recovery_without_raw_data():
    decoded = decode_turn_result({"storage_version": 1, "response": {"secret": "PRIVATE"}})
    assert decoded.continuation_unavailable
    assert decoded.response.status == "insufficient_data"
    assert "PRIVATE" not in decoded.response.model_dump_json()


def test_pending_question_cannot_exist_in_ready_phase_or_with_unmapped_options():
    pending = pending_state().pending_question
    with pytest.raises(ValidationError):
        AgentContinuationState(observed_draft_revision=3, pending_question=pending)
    with pytest.raises(ValidationError):
        PendingAgentQuestion(**{**pending.model_dump(), "choices": {}})


def test_legacy_encoding_does_not_wrap_guided_results():
    assert encode_turn_result(response()) == response().model_dump(mode="json")
    assert decode_turn_result(None).response is None
