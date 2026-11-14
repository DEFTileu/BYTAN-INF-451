"""The HTTP contract. Every route returns or accepts one of these; the frontend mirrors them in
frontend/src/api/types.ts. Change both together."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat"]
SectionKind = Literal["lecture", "practice", "lab"]


# ---------- auth / account ----------

class Credentials(BaseModel):
    email: str = Field(description="A valid email address for a demo account")
    password: str = Field(min_length=8, max_length=128)


class Me(BaseModel):
    id: str
    email: str
    first_name: str = ""
    last_name: str = ""
    program: str = ""
    year: Optional[int] = None
    credit_limit: int = 21
    source: Literal["email", "sdu"] = "email"
    language: Literal["en", "ru", "kk"] = "en"
    theme: Literal["system", "light", "dark"] = "system"
    synced_at: Optional[datetime] = None


class MeUpdate(BaseModel):
    first_name: Optional[str] = Field(default=None, max_length=80)
    last_name: Optional[str] = Field(default=None, max_length=80)
    program: Optional[str] = Field(default=None, max_length=120)
    year: Optional[int] = Field(default=None, ge=1, le=6)
    language: Optional[Literal["en", "ru", "kk"]] = None
    theme: Optional[Literal["system", "light", "dark"]] = None


class SignInMethods(BaseModel):
    email: bool = True
    sdu: bool = False


class TranscriptRow(BaseModel):
    code: str
    title: str
    grade: str
    passed: bool
    credits: int
    semester: Optional[int] = Field(default=None, description="Curriculum semester, 1-based; None when SDU gives none")
    ects: Optional[int] = None
    kind: Optional[Literal["mandatory", "elective"]] = None
    in_progress: bool = Field(default=False, description="Taken this semester; grade is 'IP', not a result")
    grade_point: Optional[float] = Field(default=None, description="4.0 scale, from the letter grade")


class Preferences(BaseModel):
    earliest_start: Optional[str] = Field(default=None, description="HH:MM, e.g. 10:30",
                                          pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    free_days: list[Weekday] = Field(default_factory=list, description="Preferred, not required")


class SemesterSummary(BaseModel):
    semester: Optional[int] = Field(description="None groups rows SDU gave no semester for")
    credits_earned: int
    gpa: Optional[float] = None


class Profile(BaseModel):
    me: Me
    transcript: list[TranscriptRow] = Field(description="Ordered by semester, then code")
    gpa: Optional[float] = Field(default=None, description="Estimate from letter grades, credit-weighted")
    credits_earned: int = 0
    semesters: list[SemesterSummary] = Field(default_factory=list, description="In transcript order")
    study_plan: list[str] = Field(description="Course codes planned for this semester")
    preferences: Preferences


# ---------- catalog ----------

class Slot(BaseModel):
    weekday: Weekday
    start: str = Field(description="HH:MM; SDU periods start at :30 and last 50 minutes")
    end: str
    room: str


class Section(BaseModel):
    id: str = Field(description="e.g. INF351-02P")
    course_code: str
    kind: SectionKind
    number: str
    instructor: str
    capacity: int
    enrolled: int
    seats_left: int
    slots: list[Slot]


class Course(BaseModel):
    code: str
    title: str
    credits: int
    kind: Literal["mandatory", "elective"]
    department: str
    requires: list[str] = Field(default_factory=list)
    corequires: list[str] = Field(default_factory=list)
    prerequisites_known: bool = Field(default=True, description="False when the data source does not publish them, or BYTAN could not read them all")
    requisites_text: Optional[str] = Field(default=None, description="Prerequisites exactly as SDU lists them")
    semester: Optional[int] = Field(default=None, description="Curriculum semester, 1-based")
    year: Optional[int] = Field(default=None, description="Study year of that semester")
    ects: Optional[int] = None
    theory_hours: Optional[int] = None
    practice_hours: Optional[str] = None
    elective_group: Optional[str] = None
    sections: list[Section] = Field(default_factory=list)


# ---------- planning (deterministic domain) ----------

class CourseCheck(BaseModel):
    code: str
    eligible: bool | None = Field(description="None when SDU does not publish prerequisites (unknown, not open)")
    retake: bool = False
    missing: list[str] = Field(default_factory=list, description="Prerequisites not passed")
    reason: str = Field(description="One plain sentence for the UI")


class Conflict(BaseModel):
    a: str = Field(description="Section id")
    b: str
    weekday: Weekday
    start: str
    end: str


class PlanCheckRequest(BaseModel):
    section_ids: list[str]


class PlanCheck(BaseModel):
    courses: list[CourseCheck]
    conflicts: list[Conflict]
    credits: int
    credit_limit: int
    over_limit: bool


class BuildRequest(BaseModel):
    course_codes: list[str]
    preferences: Optional[Preferences] = None


class Meeting(BaseModel):
    section_id: str
    course_code: str
    kind: SectionKind
    weekday: Weekday
    start: str
    end: str
    room: str


class VariantMetrics(BaseModel):
    early_days: int = Field(description="Days with a class starting before 10:30")
    free_day_classes: int = Field(description="Classes on the student's preferred free days")
    gaps: int = Field(description="Empty periods between classes, summed over the week")
    tightest_section: Optional[str] = None
    tightest_seats: Optional[int] = None


class Variant(BaseModel):
    id: str = Field(description="A, B or C")
    section_ids: list[str]
    meetings: list[Meeting]
    metrics: VariantMetrics
    conflicts: list[Conflict] = Field(default_factory=list)


class BuildResult(BaseModel):
    variants: list[Variant]
    unplaced: list[str] = Field(default_factory=list, description="Course codes with no valid combination")


class Recommendation(BaseModel):
    code: str
    title: str
    credits: int
    score: float
    reasons: list[str]


# ---------- chats + assistant ----------

ToolName = Literal[
    "get_student_context", "get_available_courses", "get_course_details", "get_prerequisites",
    "check_eligibility", "check_selection", "explain_locked_course", "get_recommendation_candidates",
    "recommend_courses", "detect_conflicts", "build_timetable", "update_preferences", "ask_question",
]
ToolStatus = Literal["running", "ok", "insufficient_data", "error"]


class ToolTrace(BaseModel):
    id: str
    name: ToolName
    status: ToolStatus
    note: str = ""


class QuestionOption(BaseModel):
    id: str
    label: str
    meta: str = ""


class Question(BaseModel):
    id: str
    title: str
    options: list[QuestionOption]
    multi: bool = False


CardKind = Literal["plan", "course", "locked", "recommend", "conflict", "preferences", "variants", "saved", "missing_data"]


class Card(BaseModel):
    kind: CardKind
    data: dict[str, Any]


class Message(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    text: str
    tools: list[ToolTrace] = Field(default_factory=list)
    cards: list[Card] = Field(default_factory=list)
    question: Optional[Question] = None
    created_at: datetime


class ChatSummary(BaseModel):
    id: str
    title: str
    meta: str = Field(default="", description="One short status line for the sidebar")
    updated_at: datetime


class SavedPlan(BaseModel):
    variant: Variant
    saved_at: datetime


class Chat(BaseModel):
    id: str
    title: str
    messages: list[Message]
    variants: list[Variant] = Field(default_factory=list, description="Latest built variants, for the pane")
    saved: Optional[SavedPlan] = None


class ChatCreate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=80)


class ChatRename(BaseModel):
    title: str = Field(min_length=1, max_length=80)


class SendMessage(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    answer: Optional[dict[str, list[str]]] = Field(default=None, description="question_id -> chosen option ids")


class SavePlan(BaseModel):
    variant_id: str


class ApiError(BaseModel):
    error: str
    message: str
