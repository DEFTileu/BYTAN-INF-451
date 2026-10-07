"""Durable chats are separate from editable registration plans."""

from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.assistant import AssistantChatResponse
from app.schemas.common import ErrorDetail


class AssistantConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    draft_id: str = Field(min_length=32, max_length=32, description="An owned saved plan.")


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
    message: str = Field(min_length=1, max_length=2000)

    @field_validator("message")
    @classmethod
    def nonblank_message(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("message must not be blank")
        return value.strip()


class AssistantTurnRead(BaseModel):
    id: str
    request_id: str
    sequence: int
    message: str
    status: Literal["pending", "completed", "failed", "interrupted"]
    result: Optional[AssistantChatResponse] = None
    error: Optional[ErrorDetail] = None
    draft_revision: int
    created_at: datetime


class AssistantConversationRead(AssistantConversationSummary):
    turns: list[AssistantTurnRead]
    next_before: Optional[int] = Field(default=None, description="Cursor for older turns.")
