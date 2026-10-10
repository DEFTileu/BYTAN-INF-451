"""Private continuation stored beside the public response in an existing turn JSON column."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from app.ai.schemas.conversation import PreferencesDelta
from app.schemas.assistant import AssistantChatResponse
from app.schemas.assistant_questions import (
    AskQuestionInput,
    AssistantGoal,
    AssistantLanguage,
    AssistantQuestion,
)
from app.schemas.timetable import PreferencesRequest


class QuestionChoice(BaseModel):
    model_config = ConfigDict(extra="forbid")

    goal: Optional[AssistantGoal] = None
    course_codes: list[str] = Field(default_factory=list, max_length=20)
    preferences: Optional[PreferencesDelta] = None


class QuestionResumeResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    outcome: Literal["answered", "cancelled", "superseded"]
    selected: list[str] = Field(default_factory=list, max_length=20)
    goal: Optional[AssistantGoal] = None
    course_codes: list[str] = Field(default_factory=list, max_length=20)
    preferences: Optional[PreferencesRequest] = None


class PendingAgentQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    call_id: str = Field(min_length=1, max_length=200)
    arguments: AskQuestionInput
    question: AssistantQuestion
    choices: dict[str, QuestionChoice] = Field(default_factory=dict, max_length=50)

    @model_validator(mode="after")
    def grounded_choices(self):
        if self.question.purpose != "clarification":
            raise ValueError("native questions must have clarification purpose")
        if set(self.choices) != {option.id for option in self.question.options}:
            raise ValueError("question choices must match server option mappings")
        return self


class AgentResultReference(BaseModel):
    model_config = ConfigDict(extra="forbid")

    turn_id: str = Field(min_length=32, max_length=32)
    draft_revision: int = Field(ge=1)


class AgentContinuationState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: Literal[1] = 1
    phase: Literal["ready", "waiting_for_answer"] = "ready"
    language: AssistantLanguage = "en"
    goal: Optional[AssistantGoal] = None
    selected_course_codes: list[str] = Field(default_factory=list, max_length=20)
    preferences: PreferencesRequest = Field(default_factory=PreferencesRequest)
    observed_draft_revision: int = Field(ge=1)
    sanitized_task_request: str = Field(default="", max_length=2000)
    result_references: list[AgentResultReference] = Field(default_factory=list, max_length=4)
    pending_question: Optional[PendingAgentQuestion] = None

    @field_validator("version", mode="before")
    @classmethod
    def exact_version(cls, value):
        if type(value) is not int or value != 1:
            raise ValueError("unsupported state version")
        return value

    @model_validator(mode="after")
    def valid_phase(self):
        if (self.phase == "waiting_for_answer") != (self.pending_question is not None):
            raise ValueError("waiting phase must have exactly one pending question")
        return self


class StoredAssistantTurnResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    storage_version: Literal[1] = 1
    response: AssistantChatResponse
    agent_state: Optional[AgentContinuationState] = None
    schedule_result: Optional[AssistantChatResponse] = None

    @field_validator("storage_version", mode="before")
    @classmethod
    def exact_version(cls, value):
        if type(value) is not int or value != 1:
            raise ValueError("unsupported storage version")
        return value


@dataclass(frozen=True)
class DecodedAssistantTurnResult:
    response: Optional[AssistantChatResponse]
    agent_state: Optional[AgentContinuationState] = None
    continuation_unavailable: bool = False
    schedule_result: Optional[AssistantChatResponse] = None


def _visible_response(data: object) -> AssistantChatResponse:
    try:
        return AssistantChatResponse.model_validate(data)
    except (ValidationError, TypeError):
        return AssistantChatResponse(
            intent="unsupported",
            status="insufficient_data",
            reply="This saved response is unavailable. Start a new request or use a manual tool.",
        )


def decode_turn_result(data: Optional[dict]) -> DecodedAssistantTurnResult:
    """History is readable without interpreting an unsupported private continuation version."""

    if data is None:
        return DecodedAssistantTurnResult(None)
    if not isinstance(data, dict):
        return DecodedAssistantTurnResult(_visible_response(data), continuation_unavailable=True)
    if "storage_version" not in data:
        return DecodedAssistantTurnResult(_visible_response(data))
    response = _visible_response(data.get("response"))
    if type(data.get("storage_version")) is not int or data.get("storage_version") != 1:
        return DecodedAssistantTurnResult(response, continuation_unavailable=True)
    try:
        stored = StoredAssistantTurnResult.model_validate(data)
    except (ValidationError, TypeError):
        return DecodedAssistantTurnResult(response, continuation_unavailable=True)
    return DecodedAssistantTurnResult(
        stored.response, stored.agent_state, schedule_result=stored.schedule_result
    )


def encode_turn_result(
    response: AssistantChatResponse,
    state: Optional[AgentContinuationState] = None,
    schedule_result: Optional[AssistantChatResponse] = None,
) -> dict:
    if state is None:
        return response.model_dump(mode="json")
    return StoredAssistantTurnResult(
        response=response, agent_state=state, schedule_result=schedule_result
    ).model_dump(mode="json")
