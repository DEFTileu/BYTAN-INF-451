"""Small service-backed tools for greeting and course questions; no eager section fetches."""

from typing import Optional

from pydantic import BaseModel, Field

from app.ai.schemas.tool_contracts import ToolInput
from app.ai.schemas.tools import ToolResult
from app.ai.tools.registry import ToolRegistry, ToolSpec
from app.models.account import AccountModel
from app.schemas.assistant_questions import AssistantStudentContext
from app.schemas.catalog import CourseRead


class StudyCoursesInput(ToolInput):
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=50, ge=1, le=50)
    scheduling: bool = Field(default=False, description="Use only current study-plan courses.")


class StudyCoursesOutput(BaseModel):
    courses: list[CourseRead]
    total: int


GUIDED_TOOL_SPECS = [
    ToolSpec(
        "get_student_context",
        "Read a compact normalized study summary without names, IDs or transcript rows.",
        ToolInput,
        AssistantStudentContext,
    ),
    ToolSpec(
        "get_study_courses",
        "Read course choices from this session's normalized study catalog. "
        "Study-plan membership does not prove current registration availability.",
        StudyCoursesInput,
        StudyCoursesOutput,
    ),
]


class GuidedTools:
    def __init__(self, assistant, account: Optional[AccountModel]):
        self.assistant = assistant
        self.account = account
        self.questions = ToolRegistry(resolver=assistant._resolver, account=account)

    def get_student_context(self) -> ToolResult:
        context = self.assistant.study_context(self.account)
        return ToolResult.success("get_student_context", context.model_dump(mode="json"))

    def get_study_courses(self, *, offset=0, limit=50, scheduling=False) -> ToolResult:
        request = StudyCoursesInput(offset=offset, limit=limit, scheduling=scheduling)
        courses = self.assistant.study_courses(account=self.account, scheduling=scheduling)
        output = StudyCoursesOutput(
            courses=courses[request.offset : request.offset + request.limit], total=len(courses)
        )
        return ToolResult.success("get_study_courses", output.model_dump(mode="json"))

    def ask_question(self, **arguments) -> ToolResult:
        return self.questions.call("ask_question", **arguments)
