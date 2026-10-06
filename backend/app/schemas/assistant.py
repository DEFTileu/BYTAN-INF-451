"""HTTP contract for the registration assistant."""

from typing import Literal, Optional

from pydantic import BaseModel, Field


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class AssistantChatResponse(BaseModel):
    intent: Literal["list_courses", "list_sections", "check_eligibility", "unsupported"]
    status: Literal["ok", "insufficient_data"]
    reply: str
    course_codes: list[str] = Field(default_factory=list)
    sections: list[str] = Field(default_factory=list)
    eligible: Optional[bool] = None
    reasons: list[str] = Field(default_factory=list)
