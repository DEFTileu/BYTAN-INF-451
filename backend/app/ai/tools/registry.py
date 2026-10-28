"""Typed tools over one server-bound student's deterministic services."""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any, Callable, Dict, List, Optional, Type

from pydantic import BaseModel, ValidationError

from app.ai.schemas.tool_contracts import (
    CandidateRead,
    CandidatesOutput,
    ConflictsInput,
    CourseInput,
    CourseOutput,
    CoursesOutput,
    EligibilityInput,
    ExcludedRead,
    ListCoursesInput,
    LockedOutput,
    PreferenceInput,
    PreferencesOutput,
    PrerequisitesOutput,
    RecommendationInput,
    RecommendationsOutput,
    SelectionInput,
    TimetableInput,
    ToolInput,
)
from app.ai.schemas.tools import ToolResult
from app.core.errors import BytanError, DataUnavailableError, NotFoundError
from app.domain.models import Preferences
from app.domain.recommendations import build_candidate_pool
from app.domain.timetable import find_incomplete_sections
from app.models.account import AccountModel
from app.schemas.assistant_questions import AskQuestionInput, AskQuestionOutput
from app.schemas.catalog import CourseRead, SectionRead
from app.schemas.eligibility import EligibilityCheckResponse, EligibilityRead
from app.schemas.recommendations import RecommendationRead
from app.schemas.registration import RegistrationContextRead
from app.schemas.timetable import (
    BuildTimetableResponse,
    ConflictCheckResponse,
    ConflictRead,
    SectionAlternativesRead,
)
from app.services.assistant_questions import AssistantQuestionService
from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService
from app.services.recommendations import RecommendationService
from app.services.registration import RegistrationContextService
from app.services.students import StudentResolver
from app.services.timetable import TimetableService


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_model: Type[BaseModel]
    output_model: Type[BaseModel]

    @property
    def parameters(self) -> Dict[str, Any]:
        return self.input_model.model_json_schema()


TOOL_SPECS: List[ToolSpec] = [
    ToolSpec(
        "ask_question",
        "Ask the student a structured question before proceeding with missing input. "
        "Only use course options that came from the current normalized catalog.",
        AskQuestionInput,
        AskQuestionOutput,
    ),
    ToolSpec(
        "get_student_context",
        (
            "Read this student's normalized registration context and missing data, "
            "without identifying information."
        ),
        ToolInput,
        RegistrationContextRead,
    ),
    ToolSpec(
        "get_available_courses",
        "List courses with offered sections this semester. Paginate before naming any course.",
        ListCoursesInput,
        CoursesOutput,
    ),
    ToolSpec(
        "get_course_details",
        (
            "Read a course, its sections, meeting times and seats. Unknown prerequisite "
            "rules are explicitly null."
        ),
        CourseInput,
        CourseOutput,
    ),
    ToolSpec(
        "get_prerequisites",
        (
            "Read prerequisite and co-requisite rules. Unknown rules return "
            "insufficient_data, never an empty rule."
        ),
        CourseInput,
        PrerequisitesOutput,
    ),
    ToolSpec(
        "check_eligibility",
        (
            "Check a course against this student's academic record and selected courses. "
            "Required unknown data prevents a confirmed verdict."
        ),
        EligibilityInput,
        EligibilityRead,
    ),
    ToolSpec(
        "check_selection",
        ("Check a whole course selection, including whether its co-requisites are eligible."),
        SelectionInput,
        EligibilityCheckResponse,
    ),
    ToolSpec(
        "explain_locked_course",
        (
            "Explain a confirmed locked-course verdict from deterministic reasons, "
            "including missing prerequisite codes."
        ),
        CourseInput,
        LockedOutput,
    ),
    ToolSpec(
        "get_recommendation_candidates",
        (
            "Build offered, academically eligible candidates before ranking; return the "
            "reasons for excluded courses."
        ),
        ToolInput,
        CandidatesOutput,
    ),
    ToolSpec(
        "recommend_courses",
        (
            "Rank offered courses for this student using deterministic signals, with the "
            "reasons that produced every score."
        ),
        RecommendationInput,
        RecommendationsOutput,
    ),
    ToolSpec(
        "detect_conflicts",
        (
            "Find overlaps among selected section IDs and, for each conflicting section, "
            "replacement sections that clear its conflicts. Missing meeting times return "
            "insufficient_data rather than a conflict-free claim."
        ),
        ConflictsInput,
        ConflictCheckResponse,
    ),
    ToolSpec(
        "build_timetable",
        (
            "Build a complete conflict-free timetable for every requested course, using "
            "saved preferences unless explicitly overridden. Read search_complete: an "
            "unfinished search cannot prove infeasibility or optimal ranking."
        ),
        TimetableInput,
        BuildTimetableResponse,
    ),
    ToolSpec(
        "update_preferences",
        (
            "Validate and return a preference delta for conversation state. This tool "
            "does not write a saved account preference profile."
        ),
        PreferenceInput,
        PreferencesOutput,
    ),
]


class ToolRegistry:
    def __init__(
        self,
        catalog: Optional[CatalogService] = None,
        eligibility: Optional[EligibilityService] = None,
        timetable: Optional[TimetableService] = None,
        recommendations: Optional[RecommendationService] = None,
        *,
        resolver: Optional[StudentResolver] = None,
        account: Optional[AccountModel] = None,
        preferences: Optional[Preferences] = None,
    ) -> None:
        self._resolver = resolver or StudentResolver(catalog)
        self._catalog = self._resolver.catalog
        self._account = account
        self._preferences = preferences or Preferences()
        self._eligibility = eligibility or EligibilityService(resolver=self._resolver)
        self._timetable = timetable or TimetableService(self._catalog)
        self._recommendations = recommendations or RecommendationService(resolver=self._resolver)
        self._specs = {spec.name: spec for spec in TOOL_SPECS}
        self._handlers: Dict[str, Callable[..., ToolResult]] = {
            spec.name: getattr(self, spec.name) for spec in TOOL_SPECS
        }

    @property
    def names(self) -> List[str]:
        return sorted(self._handlers)

    @property
    def preferences(self) -> Preferences:
        return self._preferences

    def with_preferences(self, preferences: Preferences) -> ToolRegistry:
        return ToolRegistry(
            resolver=self._resolver,
            account=self._account,
            preferences=preferences,
            eligibility=self._eligibility,
            timetable=self._timetable,
            recommendations=self._recommendations,
        )

    def call(self, name: str, /, **arguments: Any) -> ToolResult:
        spec = self._specs.get(name)
        if spec is None:
            return ToolResult.invalid(name, "Unknown tool.")
        try:
            validated = spec.input_model.model_validate(arguments)
        except ValidationError as error:
            fields = sorted({str(item["loc"][0]) for item in error.errors() if item["loc"]})
            return ToolResult.invalid(name, "Invalid tool arguments.", fields=fields)
        try:
            result = self._handlers[name](**validated.model_dump(exclude_unset=True))
            if result.ok:
                output = spec.output_model.model_validate(result.data)
                result = ToolResult.success(name, output.model_dump(mode="json"))
            return result
        except (DataUnavailableError, NotFoundError) as error:
            return ToolResult.insufficient_data(name, error.message, **error.details)
        except BytanError as error:
            # External errors may include private transport details. Only the stable code leaves.
            return ToolResult.failed(
                name,
                "The registration data service could not complete this check.",
                code=error.code,
            )
        except Exception:
            return ToolResult.failed(name, "The registration check failed. Please try again.")

    def ask_question(self, **arguments: Any) -> ToolResult:
        output = AssistantQuestionService().ask(AskQuestionInput.model_validate(arguments))
        return ToolResult.success("ask_question", output.model_dump(mode="json"))

    def get_student_context(self) -> ToolResult:
        context = RegistrationContextService(
            self._resolver, self._account, self._preferences
        ).read()
        return ToolResult.success("get_student_context", context.model_dump(mode="json"))

    def get_available_courses(
        self, search: Optional[str] = None, limit: int = 20, offset: int = 0
    ) -> ToolResult:
        catalog = self._catalog.catalog()
        courses = [
            course for code, course in sorted(catalog.courses.items()) if catalog.sections_for(code)
        ]
        if search:
            needle = search.casefold()
            courses = [
                course
                for course in courses
                if needle in course.code.casefold() or needle in course.title.casefold()
            ]
        return ToolResult.success(
            "get_available_courses",
            {
                "courses": [
                    CourseRead.from_domain(course).model_dump(mode="json")
                    for course in courses[offset : offset + limit]
                ],
                "total": len(courses),
                "limit": limit,
                "offset": offset,
            },
        )

    def get_course_details(self, course_code: str) -> ToolResult:
        course = self._catalog.get_course(course_code)
        catalog = self._catalog.catalog()
        rule = catalog.rule(course_code)
        return ToolResult.success(
            "get_course_details",
            {
                "course": CourseRead.from_domain(course).model_dump(mode="json"),
                "sections": [
                    SectionRead.from_domain(section).model_dump(mode="json")
                    for section in catalog.sections_for(course_code)
                ],
                "prerequisites_known": catalog.prerequisites_known,
                "requires": list(rule.requires) if catalog.prerequisites_known else None,
                "corequires": list(rule.corequires) if catalog.prerequisites_known else None,
            },
        )

    def get_prerequisites(self, course_code: str) -> ToolResult:
        self._catalog.get_course(course_code)
        catalog = self._catalog.catalog()
        if not catalog.prerequisites_known:
            return ToolResult.insufficient_data(
                "get_prerequisites",
                "Prerequisite rules were not supplied.",
                missing_fields=["prerequisites"],
            )
        rule = catalog.rule(course_code)
        return ToolResult.success(
            "get_prerequisites",
            {
                "course_code": course_code,
                "requires": list(rule.requires),
                "corequires": list(rule.corequires),
            },
        )

    def check_eligibility(
        self, course_code: str, selected_codes: Optional[List[str]] = None
    ) -> ToolResult:
        for code in selected_codes or []:
            self._catalog.get_course(code)
        result = self._eligibility.check(
            course_code, account=self._account, selected_codes=selected_codes or ()
        )
        if not result.complete:
            return self._missing_academic_data("check_eligibility")
        return ToolResult.success(
            "check_eligibility", EligibilityRead.from_domain(result).model_dump(mode="json")
        )

    def check_selection(self, course_codes: List[str]) -> ToolResult:
        results = self._eligibility.check_many(course_codes, account=self._account)
        if any(not result.complete for result in results):
            return self._missing_academic_data("check_selection")
        return ToolResult.success(
            "check_selection",
            {
                "results": [
                    EligibilityRead.from_domain(result).model_dump(mode="json")
                    for result in results
                ]
            },
        )

    def explain_locked_course(self, course_code: str) -> ToolResult:
        result = self._eligibility.check(course_code, account=self._account)
        if not result.complete:
            return self._missing_academic_data("explain_locked_course")
        return ToolResult.success(
            "explain_locked_course",
            {
                "course_code": course_code,
                "locked": not result.eligible,
                "missing_prerequisites": list(result.missing_prerequisites),
                "reasons": [reason.message for reason in result.blocking_reasons],
            },
        )

    def _missing_academic_data(self, name: str) -> ToolResult:
        missing = []
        if not self._catalog.catalog().prerequisites_known:
            missing.append("prerequisites")
        return ToolResult.insufficient_data(
            name,
            "Required academic data was not supplied: " + ", ".join(missing),
            missing_fields=missing,
        )

    def _academic_data_missing(self) -> bool:
        return not self._catalog.catalog().prerequisites_known

    def get_recommendation_candidates(self) -> ToolResult:
        if self._academic_data_missing():
            return self._missing_academic_data("get_recommendation_candidates")
        pool = build_candidate_pool(
            self._resolver.resolve(account=self._account), self._catalog.catalog()
        )
        return ToolResult.success(
            "get_recommendation_candidates",
            {
                "candidates": [
                    CandidateRead(
                        course_code=item.course_code,
                        origin=item.origin.value,
                        in_study_plan=item.in_study_plan,
                        open_section_count=item.open_section_count,
                        eligibility=EligibilityRead.from_domain(item.eligibility),
                    ).model_dump(mode="json")
                    for item in pool.candidates
                ],
                "excluded": [
                    ExcludedRead(
                        course_code=item.course_code,
                        reasons=[reason.message for reason in item.reasons],
                    ).model_dump(mode="json")
                    for item in pool.excluded
                ],
            },
        )

    def recommend_courses(
        self,
        limit: int = 5,
        include_ineligible: bool = False,
    ) -> ToolResult:
        if self._academic_data_missing():
            return self._missing_academic_data("recommend_courses")
        items = self._recommendations.recommend(
            account=self._account,
            limit=limit,
            include_ineligible=include_ineligible,
        )
        return ToolResult.success(
            "recommend_courses",
            {
                "recommendations": [
                    RecommendationRead.from_domain(item).model_dump(mode="json") for item in items
                ]
            },
        )

    def detect_conflicts(self, section_ids: List[str]) -> ToolResult:
        conflicts = self._timetable.detect_conflicts(section_ids)
        alternatives = (
            self._timetable.suggest_alternatives(section_ids, self._preferences.required_free_days)
            if conflicts
            else ()
        )
        seats_fetched_at = self._timetable.seats_fetched_at() if alternatives else {}
        return ToolResult.success(
            "detect_conflicts",
            {
                "has_conflict": bool(conflicts),
                "conflicts": [
                    ConflictRead.from_domain(conflict).model_dump(mode="json")
                    for conflict in conflicts
                ],
                "alternatives": [
                    SectionAlternativesRead.from_domain(found, seats_fetched_at).model_dump(
                        mode="json"
                    )
                    for found in alternatives
                ],
            },
        )

    def build_timetable(
        self,
        course_codes: List[str],
        limit: int = 3,
        **overrides: Any,
    ) -> ToolResult:
        overrides = {
            key: tuple(value) if isinstance(value, list) else value
            for key, value in overrides.items()
        }
        preferences = replace(self._preferences, **overrides)
        catalog = self._catalog.catalog()
        incomplete = find_incomplete_sections(course_codes, catalog)
        if incomplete:
            return ToolResult.insufficient_data(
                "build_timetable",
                "Some sections have no known meeting times or seat capacity.",
                missing_fields=[
                    field
                    for field, ids in (
                        ("schedule", incomplete.missing_schedule_section_ids),
                        ("capacity", incomplete.unknown_capacity_section_ids),
                    )
                    if ids
                ],
                section_ids=sorted(
                    {
                        *incomplete.missing_schedule_section_ids,
                        *incomplete.unknown_capacity_section_ids,
                    }
                ),
            )
        result = self._timetable.build(course_codes, preferences, limit=limit)
        return ToolResult.success(
            "build_timetable", BuildTimetableResponse.from_domain(result).model_dump(mode="json")
        )

    def update_preferences(self, **preferences: Any) -> ToolResult:
        return ToolResult.success("update_preferences", {"preferences": preferences})
