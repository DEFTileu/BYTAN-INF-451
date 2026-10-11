"""Bounded interactive questions and resumable assistant state."""

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AssistantLanguage = Literal["en", "ru", "kk"]
AssistantGoal = Literal[
    "build_timetable", "list_courses", "list_sections", "check_draft", "check_eligibility"
]
QuestionStage = Literal["goal", "courses", "preferences"]


class AssistantQuestionOption(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=64, description="Stable server-owned answer value.")
    title: str = Field(min_length=1, max_length=160, description="Localized choice label.")
    description: Optional[str] = Field(default=None, max_length=300)
    disabled_reason: Optional[str] = Field(default=None, max_length=300)


class AskQuestionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stage: QuestionStage = Field(description="The information the assistant needs next.")
    prompt: str = Field(min_length=1, max_length=500, description="Localized question text.")
    options: list[AssistantQuestionOption] = Field(default_factory=list, max_length=50)
    mode: Literal["single", "multi"] = Field(default="single")
    allow_other: bool = Field(default=True, description="Accept a bounded free-text answer.")
    optional: bool = Field(default=False, description="Whether an empty answer is valid.")

    @model_validator(mode="after")
    def unique_options(self):
        if len({option.id for option in self.options}) != len(self.options):
            raise ValueError("question options must have unique ids")
        return self


class AssistantQuestion(AskQuestionInput):
    id: str = Field(min_length=32, max_length=32, description="Id of this open question.")
    purpose: Literal["guided", "clarification"] = Field(
        default="guided",
        description="Guided navigation or an agent clarification; older saved cards are guided.",
    )


class AskQuestionOutput(BaseModel):
    question: AssistantQuestion


class AssistantQuestionAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: str = Field(min_length=32, max_length=32)
    selected: list[str] = Field(default_factory=list, max_length=20)
    other: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("selected")
    @classmethod
    def valid_selections(cls, values):
        if len(values) != len(set(values)) or any(not v or len(v) > 64 for v in values):
            raise ValueError("selected options must be unique bounded values")
        return values


class AssistantFlowState(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stage: Literal["goal", "courses", "preferences", "complete"]
    language: AssistantLanguage = "en"
    goal: Optional[AssistantGoal] = None
    selected_course_codes: list[str] = Field(default_factory=list, max_length=20)
    draft_course_codes: list[str] = Field(
        default_factory=list,
        max_length=20,
        description="Draft courses observed at this turn; detects later manual plan edits.",
    )


class AssistantStudentContext(BaseModel):
    source: Literal["sdu", "stored", "fixture"] = Field(description="Source of student context.")
    program: Optional[str] = None
    year: Optional[int] = None
    course_count: int = Field(ge=0, description="Courses in the normalized study catalog.")
