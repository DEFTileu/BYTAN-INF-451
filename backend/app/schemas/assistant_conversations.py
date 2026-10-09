"""Durable chats are separate from editable registration plans."""

from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.assistant import AssistantChatResponse
from app.schemas.assistant_questions import AssistantLanguage, AssistantQuestionAnswer
from app.schemas.common import ErrorDetail


class AssistantConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    draft_id: str = Field(min_length=32, max_length=32, description="An owned saved plan.")


class AssistantConversationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1, description="Current conversation revision.")
    title: str = Field(min_length=1, max_length=100, description="New chat name.")

    @field_validator("title")
    @classmethod
    def nonblank_title(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("title must not be blank")
        return value.strip()


class AssistantConversationSummary(BaseModel):
    id: str
    draft_id: str
    title: str
    revision: int
    data_source: Literal["live", "fixture"]
    updated_at: datetime


class AssistantConversationList(BaseModel):
    items: list[AssistantConversationSummary]
    next_offset: Optional[int] = None


class AssistantTurnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID = Field(description="Reuse this UUID only when retrying the same message.")
    revision: int = Field(ge=1, description="Conversation revision at submission.")
    message: str = Field(default="", max_length=2000)
    action: Literal["message", "start", "change_courses", "change_preferences"] = Field(
        default="message", description="Start or revisit a step without applying draft changes."
    )
    language: Optional[AssistantLanguage] = None
    answer: Optional[AssistantQuestionAnswer] = None

    @model_validator(mode="after")
    def valid_input(self):
        self.message = self.message.strip()
        if self.action != "message":
            if self.message or self.answer is not None:
                raise ValueError("a navigation turn must not contain a message or answer")
        elif not self.message and self.answer is None:
            raise ValueError("a message turn needs text or a structured answer")
        return self


class AssistantTurnRead(BaseModel):
    id: str
    request_id: str
    sequence: int
    message: str
    action: Literal["message", "start", "change_courses", "change_preferences"] = "message"
    answer: Optional[AssistantQuestionAnswer] = None
    status: Literal["pending", "completed", "failed", "interrupted"]
    result: Optional[AssistantChatResponse] = None
    error: Optional[ErrorDetail] = None
    draft_revision: int
    created_at: datetime


class AssistantConversationRead(AssistantConversationSummary):
    turns: list[AssistantTurnRead]
    next_before: Optional[int] = Field(default=None, description="Cursor for older turns.")
