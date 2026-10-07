"""HTTP contract for the registration assistant."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.catalog import SectionRead
from app.schemas.common import ErrorDetail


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
    section_details: list[SectionRead] = Field(
        default_factory=list, description="Normalized section and seat data from the data source."
    )
    sections_fetched_at: dict[str, datetime] = Field(
        default_factory=dict,
        description=(
            "When BYTAN fetched each course's sections; upstream may also return cached data."
        ),
    )


class AssistantStreamEvent(BaseModel):
    event: Literal["status", "result", "error"]
    message: Optional[str] = None
    result: Optional[AssistantChatResponse] = None
    error: Optional[ErrorDetail] = None
    http_status: Optional[int] = Field(default=None, ge=100, le=599)
