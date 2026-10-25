"""HTTP contract for the registration assistant."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.assistant_questions import (
    AssistantFlowState,
    AssistantLanguage,
    AssistantQuestion,
    AssistantStudentContext,
)
from app.schemas.catalog import SectionRead
from app.schemas.common import ErrorDetail
from app.schemas.timetable import BuildTimetableResponse, ConflictCheckResponse, PreferencesRequest

# Same member order as AssistantGoal: typing treats equal Literals as one cached object, so the
# order the OpenAPI enum renders in otherwise depends on the Python version.
AssistantToolName = Literal[
    "build_timetable", "list_courses", "list_sections", "check_draft", "check_eligibility"
]


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    course_codes: list[str] = Field(default_factory=list, max_length=20)
    section_ids: list[str] = Field(default_factory=list, max_length=60)
    preferences: Optional[PreferencesRequest] = None


class AssistantChatResponse(BaseModel):
    language: Optional[AssistantLanguage] = Field(
        default=None, description="Server-selected language for native replies and controls."
    )
    intent: Literal[
        "list_courses",
        "list_sections",
        "check_eligibility",
        "build_timetable",
        "check_draft",
        "unsupported",
    ]
    status: Literal["ok", "insufficient_data"]
    reply: str
    course_codes: list[str] = Field(default_factory=list)
    sections: list[str] = Field(default_factory=list)
    eligible: Optional[bool] = None
    reasons: list[str] = Field(default_factory=list)
    timetables: Optional[BuildTimetableResponse] = None
    conflicts: Optional[ConflictCheckResponse] = None
    preferences: Optional[PreferencesRequest] = None
    section_details: list[SectionRead] = Field(
        default_factory=list, description="Normalized section and seat data from the data source."
    )
    sections_fetched_at: dict[str, datetime] = Field(
        default_factory=dict,
        description=(
            "When BYTAN fetched each course's sections; upstream may also return cached data."
        ),
    )
    question: Optional[AssistantQuestion] = Field(
        default=None, description="The active ask_question tool result, if input is needed."
    )
    flow: Optional[AssistantFlowState] = Field(default=None, description="Resumable guided state.")
    student_context: Optional[AssistantStudentContext] = None
    tools_called: list[str] = Field(default_factory=list, max_length=10)
    is_greeting: bool = Field(default=False, description="A bootstrap turn has no user bubble.")


class AssistantStreamEvent(BaseModel):
    event: Literal["status", "result", "error"]
    message: Optional[str] = None
    result: Optional[AssistantChatResponse] = None
    error: Optional[ErrorDetail] = None
    http_status: Optional[int] = Field(default=None, ge=100, le=599)
