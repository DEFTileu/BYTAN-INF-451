"""Native tools bind to the owned web service path, not the generic offline catalog."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, time
from typing import TYPE_CHECKING, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.ai.orchestration.agent_context import safe_agent_text
from app.ai.orchestration.schedule_preferences import DAY_WORDS
from app.ai.schemas.agent_state import PendingAgentQuestion, QuestionChoice
from app.ai.schemas.assistant_plan import AssistantPlan
from app.ai.schemas.conversation import ConversationState, PreferencesDelta, StoredPreferences
from app.ai.schemas.tool_contracts import CourseInput, ToolInput
from app.ai.schemas.tools import ToolResult, ToolStatus
from app.ai.tools.guided import GuidedTools, StudyCoursesInput
from app.ai.tools.registry import ToolSpec
from app.core.errors import BytanError, DataUnavailableError, NotFoundError
from app.core.errors import ValidationError as ServiceValidationError
from app.core.execution_budget import ExecutionDeadlineExceeded
from app.domain.models import Weekday
from app.models.account import AccountModel
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.schemas.assistant_questions import (
    AskQuestionInput,
    AskQuestionOutput,
    AssistantQuestionOption,
    AssistantStudentContext,
)
from app.schemas.catalog import CourseRead
from app.schemas.timetable import PreferencesRequest

if TYPE_CHECKING:
    from app.services.assistant import AssistantService


class AgentSelectionInput(ToolInput):
    course_codes: Optional[list[str]] = Field(default=None, max_length=20)


class AgentTimetableInput(AgentSelectionInput):
    preferences: Optional[PreferencesDelta] = None


class AgentStudyCoursesInput(StudyCoursesInput):
    offset: int = Field(default=0, ge=0, strict=True)
    limit: int = Field(default=20, ge=1, le=20, strict=True)
    scheduling: bool = Field(default=False, strict=True)


class VariantInput(ToolInput):
    index: int = Field(
        ge=1, le=20, strict=True, description="One-based index in the latest result."
    )


class CompactModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CompactPreferences(CompactModel):
    earliest_start: Optional[time] = None
    latest_end: Optional[time] = None
    preferred_free_days: list[Weekday] = Field(default_factory=list, max_length=6)
    required_free_days: list[Weekday] = Field(default_factory=list, max_length=6)


class CompactPreferencesOutput(CompactModel):
    preferences: CompactPreferences


class CompactCourse(CompactModel):
    code: str = Field(min_length=1, max_length=40)
    title: str = Field(max_length=160)
    credits: int
    kind: Literal["mandatory", "elective"]


class CompactCoursesOutput(CompactModel):
    courses: list[CompactCourse] = Field(default_factory=list, max_length=20)
    total: int = Field(ge=0)
    offset: int = Field(ge=0)
    limit: int = Field(ge=1, le=20)
    has_more: bool


class CompactSlot(CompactModel):
    weekday: Weekday
    start: time
    end: time


class CompactSection(CompactModel):
    id: str = Field(min_length=1, max_length=80)
    course_code: str = Field(min_length=1, max_length=40)
    kind: Literal["N", "P", "L"]
    capacity: int
    enrolled: int
    free_seats: int = Field(ge=0)
    slots: list[CompactSlot] = Field(default_factory=list, max_length=12)
    slots_truncated: bool = False


class CompactPreferenceScore(CompactModel):
    signal: str = Field(min_length=1, max_length=80)
    satisfied: bool
    weight: float
    contribution: float


class CompactVariant(CompactModel):
    index: int = Field(ge=1, le=20)
    score: float
    section_ids: list[str] = Field(max_length=60)
    section_count: int = Field(ge=0)
    scores: list[CompactPreferenceScore] = Field(default_factory=list, max_length=12)


class CompactConflict(CompactModel):
    first_section_id: str = Field(max_length=80)
    second_section_id: str = Field(max_length=80)


class CompactSectionAlternatives(CompactModel):
    section_id: str = Field(max_length=80)
    alternative_section_ids: list[str] = Field(default_factory=list, max_length=10)
    alternative_count: int = Field(default=0, ge=0)
    unverified_count: int = Field(default=0, ge=0)


class CompactBlockingPair(CompactConflict):
    first_course: str = Field(max_length=40)
    second_course: str = Field(max_length=40)


class CompactBlockingCourseSet(CompactModel):
    courses: list[str] = Field(min_length=1, max_length=20)


class CompactResult(CompactModel):
    intent: Literal[
        "list_courses",
        "list_sections",
        "check_eligibility",
        "build_timetable",
        "check_draft",
        "unsupported",
    ]
    status: Literal["ok", "insufficient_data"]
    course_codes: list[str] = Field(max_length=20)
    eligible: Optional[bool] = None
    reasons: list[str] = Field(default_factory=list, max_length=20)
    reason_count: int = Field(default=0, ge=0)
    section_ids: list[str] = Field(default_factory=list, max_length=20)
    section_count: int = Field(default=0, ge=0)
    section_details: list[CompactSection] = Field(default_factory=list, max_length=20)
    sections_fetched_at: dict[str, datetime] = Field(default_factory=dict, max_length=20)
    found: Optional[bool] = None
    search_complete: Optional[bool] = None
    search_limit_reached: Optional[bool] = None
    section_combinations_verified: Optional[bool] = None
    construction_assumption: Optional[str] = None
    unavailable_courses: list[str] = Field(default_factory=list, max_length=20)
    blocking_pairs: list[CompactBlockingPair] = Field(default_factory=list, max_length=10)
    blocking_pair_count: int = Field(default=0, ge=0)
    blocking_course_sets: list[CompactBlockingCourseSet] = Field(
        default_factory=list, max_length=10
    )
    blocking_course_set_count: int = Field(default=0, ge=0)
    variants: list[CompactVariant] = Field(default_factory=list, max_length=3)
    variant_count: int = Field(default=0, ge=0)
    selected_variant_index: Optional[int] = Field(default=None, ge=1, le=20)
    has_conflict: Optional[bool] = None
    conflict_count: Optional[int] = None
    conflicts: list[CompactConflict] = Field(default_factory=list, max_length=10)
    alternatives: list[CompactSectionAlternatives] = Field(default_factory=list, max_length=10)
    preferences: Optional[CompactPreferences] = None


def _compact_preferences(preferences: PreferencesRequest) -> CompactPreferences:
    data = preferences.model_dump(exclude={"preferred_instructors"})
    for field in ("preferred_free_days", "required_free_days"):
        data[field] = list(dict.fromkeys(data[field]))
    return CompactPreferences.model_validate(data)


def _fact_text(value: str, course_codes: list[str]) -> str:
    mentioned = re.findall(r"\b[A-Z]{2,4}\s*\d{2,4}\b", value, re.I)
    text = re.sub(r"\b([A-Z]{2,4})\s+(\d{2,4})\b", r"\1\2", value, flags=re.I)
    fact_words = [
        "information",
        "systems",
        "engineering",
        "advanced",
        "introduction",
        "introductory",
        "normalized",
        "semester",
        "passed",
        "locked",
        "missing",
        "met",
        "cannot",
        "confirmed",
        "verified",
        "unknown",
        "offered",
        "taken",
        "together",
        "retake",
        "registration",
        "returned",
        "section",
        "class",
        "classes",
        "unavailable",
    ]
    return safe_agent_text(text, [*course_codes, *mentioned, *fact_words])[:300]


def compact_response(response: AssistantChatResponse) -> dict:
    result = CompactResult(
        intent=response.intent,
        status=response.status,
        course_codes=response.course_codes[:20],
        eligible=response.eligible,
        reasons=[_fact_text(value, response.course_codes) for value in response.reasons[:20]],
        reason_count=len(response.reasons),
        section_ids=response.sections[:20],
        section_count=len(response.sections),
        preferences=_compact_preferences(response.preferences) if response.preferences else None,
        section_details=[
            CompactSection(
                id=section.id,
                course_code=section.course_code,
                kind=section.kind,
                capacity=section.capacity,
                enrolled=section.enrolled,
                free_seats=section.free_seats,
                slots=[
                    CompactSlot(weekday=slot.weekday, start=slot.start, end=slot.end)
                    for slot in section.slots[:12]
                ],
                slots_truncated=len(section.slots) > 12,
            )
            for section in response.section_details[:20]
        ],
        sections_fetched_at=dict(list(response.sections_fetched_at.items())[:20]),
    )
    if response.timetables is not None:
        data = response.timetables
        result.found = data.found
        result.search_complete = data.search_complete
        result.search_limit_reached = data.search_limit_reached
        result.section_combinations_verified = data.section_combinations_verified
        result.construction_assumption = data.construction_assumption
        result.unavailable_courses = data.unavailable_courses[:20]
        result.blocking_pair_count = len(data.blocking_pairs)
        result.blocking_pairs = [
            CompactBlockingPair(
                first_section_id=pair.first_section_id,
                second_section_id=pair.second_section_id,
                first_course=pair.first_course,
                second_course=pair.second_course,
            )
            for pair in data.blocking_pairs[:10]
        ]
        result.blocking_course_set_count = len(data.blocking_course_sets)
        result.blocking_course_sets = [
            CompactBlockingCourseSet(courses=row.courses[:20])
            for row in data.blocking_course_sets[:10]
        ]
        result.variant_count = len(data.timetables)
        result.variants = [
            CompactVariant(
                index=index,
                score=value.score,
                section_ids=[section.id for section in value.sections][:60],
                section_count=len(value.sections),
                scores=[
                    CompactPreferenceScore(
                        signal=score.signal,
                        satisfied=score.satisfied,
                        weight=score.weight,
                        contribution=score.contribution,
                    )
                    for score in value.scores[:12]
                ],
            )
            for index, value in enumerate(data.timetables[:3], 1)
        ]
    if response.conflicts is not None:
        result.has_conflict = response.conflicts.has_conflict
        result.conflict_count = len(response.conflicts.conflicts)
        result.conflicts = [
            CompactConflict(
                first_section_id=conflict.first_section_id,
                second_section_id=conflict.second_section_id,
            )
            for conflict in response.conflicts.conflicts[:10]
        ]
        result.alternatives = [
            CompactSectionAlternatives(
                section_id=item.section_id,
                alternative_section_ids=[section.id for section in item.alternatives][:10],
                alternative_count=len(item.alternatives),
                unverified_count=len(item.unverified_section_ids),
            )
            for item in response.conflicts.alternatives[:10]
        ]
    return result.model_dump(mode="json", exclude_none=True)


AGENT_TOOL_SPECS = [
    ToolSpec(
        "get_student_context",
        "Read a compact study summary; no identity or transcript.",
        ToolInput,
        AssistantStudentContext,
    ),
    ToolSpec(
        "get_study_courses",
        "Read paginated study course choices. This is not verified "
        "registration availability. Use scheduling=true for a timetable.",
        AgentStudyCoursesInput,
        CompactCoursesOutput,
    ),
    ToolSpec(
        "ask_question",
        "Pause for a required decision. Course option IDs must be known course "
        "codes. For a single free day, use required/preferred/none options and name that day in "
        "the prompt. Never ask for known information or assert academic facts in a question.",
        AskQuestionInput,
        AskQuestionOutput,
    ),
    ToolSpec(
        "update_preferences",
        "Merge a conversation preference delta. Earliest/latest times "
        "are soft; required_free_days is hard. Does not save the account or plan.",
        PreferencesDelta,
        CompactPreferencesOutput,
    ),
    ToolSpec(
        "build_timetable",
        "Build using existing live-safe services. Omit course_codes to use "
        "current selection. Read search_complete and section_combinations_verified; never "
        "claim optimality, feasibility or registrability without their evidence.",
        AgentTimetableInput,
        CompactResult,
    ),
    ToolSpec(
        "get_course_details",
        "Read sections and seat snapshots for a validated course. "
        "Unknown data remains unknown; current seats are not guaranteed.",
        CourseInput,
        CompactResult,
    ),
    ToolSpec(
        "check_eligibility",
        "Check prerequisites using authoritative services. Student claims "
        "are not academic evidence; unavailable rules cannot confirm eligibility.",
        CourseInput,
        CompactResult,
    ),
    ToolSpec(
        "check_draft",
        "Check overlaps of the current saved section selection. "
        "No overlaps does not prove eligibility or registration availability.",
        ToolInput,
        CompactResult,
    ),
    ToolSpec(
        "show_timetable_variant",
        "Show one variant from the latest saved timetable result. "
        "This does not save it. Stale or missing results require recalculation.",
        VariantInput,
        CompactResult,
    ),
]


@dataclass
class AgentToolOutcome:
    result: ToolResult
    response: Optional[AssistantChatResponse] = None
    pending: Optional[PendingAgentQuestion] = None


class LiveAgentTools:
    def __init__(
        self,
        assistant: AssistantService,
        account: Optional[AccountModel],
        request: AssistantChatRequest,
        language: str,
        selected_codes: list[str],
        previous_schedule: Optional[AssistantChatResponse],
        schedule_is_current: bool,
    ):
        self.assistant = assistant
        self.account = account
        self.request = request
        self.language = language
        self.selected_codes = selected_codes
        self.preferences = request.preferences or PreferencesRequest()
        self.previous_schedule = previous_schedule
        self.schedule_is_current = schedule_is_current
        self.guided = GuidedTools(assistant, account)
        self.specs = {spec.name: spec for spec in AGENT_TOOL_SPECS}
        self._courses: Optional[list[CourseRead]] = None

    @property
    def courses(self) -> list[CourseRead]:
        if self._courses is None:
            self._courses = self.assistant.study_courses(account=self.account)
        return self._courses

    def normalize_selection(self, codes: list[str]) -> list[str]:
        canonical = {re.sub(r"\s+", "", value.code).upper(): value.code for value in self.courses}
        if len(codes) > 20 or any(code.upper().replace(" ", "") not in canonical for code in codes):
            raise ValueError("Choose current catalog courses.")
        return list(dict.fromkeys(canonical[code.upper().replace(" ", "")] for code in codes))

    def merge_preferences(self, delta: PreferencesDelta) -> None:
        if set(delta.required_free_days or []) & set(delta.preferred_free_days or []):
            raise ValueError("Choose one meaning for each free day.")
        state = ConversationState(
            conversation_id="native",
            preferences=StoredPreferences.from_domain(self.preferences.to_domain()),
        ).apply(delta)
        # Native question choices can replace a cleared set with all other accepted days.
        if delta.clear_free_days and delta.preferred_free_days is not None:
            state.preferences.preferred_free_days = list(delta.preferred_free_days)
        if delta.clear_required_free_days and delta.required_free_days is not None:
            state.preferences.required_free_days = list(delta.required_free_days)
        # A newly chosen hard/soft free-day meaning supersedes the opposite meaning for that day.
        if delta.required_free_days:
            state.preferences.preferred_free_days = [
                day
                for day in state.preferences.preferred_free_days
                if day not in delta.required_free_days
            ]
        if delta.preferred_free_days:
            state.preferences.required_free_days = [
                day
                for day in state.preferences.required_free_days
                if day not in delta.preferred_free_days
            ]
        self.preferences = PreferencesRequest.model_validate(state.preferences.model_dump())

    def _service_result(self, name: str, intent: str, codes: list[str]) -> AgentToolOutcome:
        codes = self.normalize_selection(codes)
        request = self.request.model_copy(
            update={
                "message": " ",
                "course_codes": codes,
                "preferences": self.preferences,
            }
        )
        if intent == "check_eligibility":
            catalog = getattr(
                self.assistant._repository, "profile_catalog", self.assistant._repository.catalog
            )()
            if not catalog.prerequisites_known:
                result = AssistantChatResponse(
                    intent="check_eligibility",
                    status="insufficient_data",
                    reply="Prerequisite rules are unavailable, so eligibility cannot be confirmed.",
                    course_codes=codes,
                )
                return AgentToolOutcome(ToolResult.insufficient_data(name, result.reply), result)
        try:
            result = self.assistant.chat(
                request, account=self.account, target_codes=codes, plan=AssistantPlan(intent=intent)
            )
        except BytanError:
            raise
        except Exception:
            raise RuntimeError("The registration service failed.") from None
        result = AssistantChatResponse.model_validate(result)
        if result.preferences is not None:
            self.preferences = result.preferences
        if intent == "build_timetable":
            self.selected_codes = codes
            self.previous_schedule = result
            self.schedule_is_current = True
        projected = compact_response(result)
        envelope = (
            ToolResult.success(name, projected)
            if result.status == "ok"
            else ToolResult.insufficient_data(name, result.reply)
        )
        return AgentToolOutcome(envelope, result)

    def call(self, name: str, arguments: dict, call_id: str) -> AgentToolOutcome:
        spec = self.specs.get(name)
        if spec is None:
            return AgentToolOutcome(ToolResult.invalid(name, "Unknown or disabled tool."))
        try:
            validated = spec.input_model.model_validate(arguments)
        except ValidationError:
            return AgentToolOutcome(
                ToolResult.invalid(name, "Invalid tool arguments. Use the declared fields.")
            )
        previous_preferences = self.preferences.model_copy(deep=True)
        previous_selection = list(self.selected_codes)
        outcome = self._dispatch(name, validated, call_id)
        if outcome.result.ok:
            try:
                output = spec.output_model.model_validate(outcome.result.data)
            except ValidationError:
                outcome = AgentToolOutcome(
                    ToolResult.failed(name, "The registration service returned an invalid result.")
                )
            else:
                outcome.result = ToolResult.success(
                    name, output.model_dump(mode="json", exclude_none=True)
                )
        if outcome.result.status in {ToolStatus.VALIDATION_ERROR, ToolStatus.SYSTEM_ERROR}:
            self.preferences = previous_preferences
            self.selected_codes = previous_selection
        return outcome

    def _dispatch(self, name: str, validated: BaseModel, call_id: str) -> AgentToolOutcome:
        try:
            if name == "get_student_context":
                context = self.assistant.study_context(self.account)
                safe = context.model_copy(
                    update={"program": _fact_text(context.program or "", []) or None}
                )
                result = ToolResult.success(name, safe.model_dump(mode="json"))
                visible = AssistantChatResponse(
                    intent="list_courses",
                    status="ok",
                    reply="Your normalized study summary is available.",
                    student_context=context,
                )
                return AgentToolOutcome(result, visible)
            if name == "get_study_courses":
                raw = self.guided.get_study_courses(**validated.model_dump())
                if not raw.ok:
                    return AgentToolOutcome(raw)
                courses = [CourseRead.model_validate(value) for value in raw.data["courses"]]
                output = CompactCoursesOutput(
                    courses=[
                        CompactCourse(
                            code=course.code,
                            title=_fact_text(course.title, [course.code])[:160],
                            credits=course.credits,
                            kind=course.kind,
                        )
                        for course in courses
                    ],
                    total=raw.data["total"],
                    offset=validated.offset,
                    limit=validated.limit,
                    has_more=validated.offset + len(courses) < raw.data["total"],
                )
                result = ToolResult.success(name, output.model_dump(mode="json"))
                visible = AssistantChatResponse(
                    intent="list_courses",
                    status="ok",
                    reply="These courses appear in your study data; availability is not confirmed.",
                    course_codes=[course["code"] for course in result.data["courses"]],
                )
                return AgentToolOutcome(result, visible)
            if name == "ask_question":
                return self._ask(validated, call_id)
            if name == "update_preferences":
                self.merge_preferences(validated)
                return AgentToolOutcome(
                    ToolResult.success(
                        name,
                        {
                            "preferences": _compact_preferences(self.preferences).model_dump(
                                mode="json"
                            )
                        },
                    )
                )
            if name == "build_timetable":
                codes = self.normalize_selection(
                    validated.course_codes
                    if validated.course_codes is not None
                    else self.selected_codes
                )
                if validated.preferences is not None:
                    self.merge_preferences(validated.preferences)
                return self._service_result(
                    name,
                    name,
                    codes,
                )
            if name in {"get_course_details", "check_eligibility"}:
                intent = "list_sections" if name == "get_course_details" else name
                return self._service_result(name, intent, [validated.course_code])
            if name == "check_draft":
                return self._service_result(name, name, self.request.course_codes)
            if name == "show_timetable_variant":
                previous = self.previous_schedule
                if not self.schedule_is_current or previous is None or previous.timetables is None:
                    return AgentToolOutcome(
                        ToolResult.invalid(name, "No current timetable result. Recalculate first.")
                    )
                if previous.preferences != self.preferences:
                    return AgentToolOutcome(
                        ToolResult.invalid(name, "Preferences changed. Recalculate first.")
                    )
                variants = previous.timetables.timetables
                if validated.index > len(variants):
                    return AgentToolOutcome(
                        ToolResult.invalid(name, "That variant is not in the saved result.")
                    )
                visible = previous.model_copy(deep=True)
                visible.timetables.timetables = [
                    variants[validated.index - 1].model_copy(deep=True)
                ]
                visible.reply = (
                    f"Variant {validated.index} is shown. Download its image or take a screenshot."
                )
                visible.question = None
                visible.flow = None
                projected = compact_response(visible)
                projected["selected_variant_index"] = validated.index
                projected["variant_count"] = len(variants)
                projected["variants"][0]["index"] = validated.index
                return AgentToolOutcome(ToolResult.success(name, projected), visible)
        except ValidationError:
            return AgentToolOutcome(
                ToolResult.failed(name, "The registration service returned an invalid result.")
            )
        except (ValueError, ServiceValidationError):
            return AgentToolOutcome(
                ToolResult.invalid(
                    name, "Invalid tool arguments. Use the declared fields and current choices."
                )
            )
        except ExecutionDeadlineExceeded:
            raise
        except (DataUnavailableError, NotFoundError):
            return AgentToolOutcome(
                ToolResult.insufficient_data(name, "Required registration data is unavailable.")
            )
        except BytanError as error:
            if error.status_code in {401, 403}:
                raise
            return AgentToolOutcome(
                ToolResult.failed(name, "The registration service could not complete this check.")
            )
        except Exception:
            return AgentToolOutcome(
                ToolResult.failed(name, "The registration service could not complete this check.")
            )
        return AgentToolOutcome(ToolResult.invalid(name, "Unknown or disabled tool."))

    def _ask(self, arguments: AskQuestionInput, call_id: str) -> AgentToolOutcome:
        from app.ai.orchestration.guided_assistant import TEXT
        from app.services.assistant_questions import AssistantQuestionService

        copy = TEXT[self.language]
        choices: dict[str, QuestionChoice] = {}
        options: list[AssistantQuestionOption] = []
        prompt = (
            copy["goal"]
            if arguments.stage == "goal"
            else copy["courses"]
            if arguments.stage == "courses"
            else copy["preferences"]
        )
        if arguments.stage == "courses":
            catalog = {course.code: course for course in self.courses}
            proposed = arguments.options or [
                AssistantQuestionOption(id=course.code, title=course.title)
                for course in self.courses[:20]
            ]
            for option in proposed:
                code = self.normalize_selection([option.id])[0]
                options.append(
                    AssistantQuestionOption(
                        id=code, title=f"{code} — {_fact_text(catalog[code].title, [code])}"[:160]
                    )
                )
                choices[code] = QuestionChoice(course_codes=[code])
        elif arguments.stage == "goal":
            if arguments.mode != "single":
                raise ValueError("Choose one goal")
            goals = {
                "build_timetable",
                "list_courses",
                "list_sections",
                "check_draft",
                "check_eligibility",
            }
            for option in arguments.options:
                if option.id not in goals:
                    raise ValueError("Unknown goal")
                options.append(AssistantQuestionOption(id=option.id, title=copy[option.id]))
                choices[option.id] = QuestionChoice(goal=option.id)
        else:
            proposed_days = [
                day
                for day, pattern in DAY_WORDS.items()
                if re.search(rf"\b(?:{pattern})\b", arguments.prompt, re.I)
            ]
            requested_days = [
                day
                for day, pattern in DAY_WORDS.items()
                if re.search(rf"\b(?:{pattern})\b", self.request.message, re.I)
            ]
            special = {option.id for option in arguments.options} & {
                "required",
                "preferred",
                "none",
            }
            known_days = (
                set(requested_days)
                | set(self.preferences.preferred_free_days)
                | set(self.preferences.required_free_days)
            )
            days = proposed_days or requested_days
            if special and (
                len(days) != 1
                or days[0] not in known_days
                or (len(requested_days) == 1 and days[0] != requested_days[0])
                or arguments.mode != "single"
                or not {option.id for option in arguments.options}
                <= {"required", "preferred", "none"}
            ):
                raise ValueError("Choose one grounded free-day meaning")
            labels = {
                "en": {
                    "required": "Required",
                    "preferred": "Preferred",
                    "none": "No free-day condition",
                },
                "ru": {
                    "required": "Обязательно",
                    "preferred": "Желательно",
                    "none": "Без этого условия",
                },
                "kk": {"required": "Міндетті", "preferred": "Қалау", "none": "Бұл шартсыз"},
            }[self.language]
            if special:
                day = days[0]
                day_label = {
                    "friday": "пятница",
                    "monday": "понедельник",
                    "tuesday": "вторник",
                    "wednesday": "среда",
                    "thursday": "четверг",
                    "saturday": "суббота",
                }.get(day, day)
                prompt = {
                    "en": f"Must {day} be free, or is it a preference?",
                    "ru": f"Свободный день ({day_label}) — обязательное условие или пожелание?",
                    "kk": f"Бос күн ({day}) — міндетті шарт па, әлде қалау ма?",
                }[self.language]
            for option in arguments.options:
                deltas = {
                    "any": PreferencesDelta(
                        clear_earliest_start=True,
                        clear_latest_end=True,
                        clear_free_days=True,
                        clear_required_free_days=True,
                    ),
                    "after_10": PreferencesDelta(earliest_start=time(10)),
                    "before_18": PreferencesDelta(latest_end=time(18)),
                    "friday_free": PreferencesDelta(preferred_free_days=["friday"]),
                }
                if special:
                    deltas.update(
                        {
                            "required": PreferencesDelta(required_free_days=days),
                            "preferred": PreferencesDelta(preferred_free_days=days),
                            "none": PreferencesDelta(
                                clear_free_days=True,
                                clear_required_free_days=True,
                                preferred_free_days=[
                                    value
                                    for value in self.preferences.preferred_free_days
                                    if value not in days
                                ],
                                required_free_days=[
                                    value
                                    for value in self.preferences.required_free_days
                                    if value not in days
                                ],
                            ),
                        }
                    )
                if option.id not in deltas:
                    raise ValueError("Unknown preference choice")
                options.append(
                    AssistantQuestionOption(
                        id=option.id, title=labels.get(option.id, copy.get(option.id, option.id))
                    )
                )
                choices[option.id] = QuestionChoice(preferences=deltas[option.id])
        if not options and not arguments.allow_other:
            raise ValueError("Question needs an answer")
        safe = AskQuestionInput(
            stage=arguments.stage,
            prompt=prompt,
            options=options,
            mode=arguments.mode,
            allow_other=arguments.allow_other,
            optional=arguments.optional,
        )
        question = (
            AssistantQuestionService()
            .ask(safe)
            .question.model_copy(update={"purpose": "clarification"})
        )
        pending = PendingAgentQuestion(
            call_id=call_id, arguments=safe, question=question, choices=choices
        )
        visible = AssistantChatResponse(
            intent="build_timetable",
            status="ok",
            reply=question.prompt,
            question=question,
            preferences=self.preferences,
            course_codes=self.selected_codes,
        )
        return AgentToolOutcome(
            ToolResult.success("ask_question", {"question": question.model_dump(mode="json")}),
            visible,
            pending,
        )
