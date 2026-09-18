"""Tool registry and implementations.

The registry is what the orchestration layer dispatches through and what an eval swaps out. Each
spec carries the description the model sees — that text is the model's entire instruction manual
for the tool, so it is written for the model, not for us.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

from app.ai.schemas.tools import ToolResult
from app.core.errors import BytanError, DataUnavailableError, NotFoundError
from app.domain.models import Preferences, Weekday
from app.schemas.catalog import CourseRead, SectionRead
from app.schemas.eligibility import EligibilityRead
from app.schemas.recommendations import RecommendationRead
from app.schemas.timetable import BuildTimetableResponse, ConflictRead
from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService
from app.services.recommendations import RecommendationService
from app.services.timetable import TimetableService


@dataclass(frozen=True)
class ToolSpec:
    """What the model is told about a tool."""

    name: str
    description: str
    parameters: Dict[str, str]


TOOL_SPECS: List[ToolSpec] = [
    ToolSpec(
        name="get_available_courses",
        description="List the courses offered this semester. Use before naming any course.",
        parameters={"search": "optional text matching a course code or title"},
    ),
    ToolSpec(
        name="get_course_details",
        description=(
            "Full detail for one course: credits, department, its lecture (N) and practice (P) "
            "sections with times and free seats, and its prerequisites."
        ),
        parameters={"course_code": "e.g. INF451"},
    ),
    ToolSpec(
        name="get_prerequisites",
        description="The courses that must be passed, or taken together, before a given course.",
        parameters={"course_code": "e.g. INF451"},
    ),
    ToolSpec(
        name="check_eligibility",
        description=(
            "Decide whether the student may register for a course. Applies prerequisites, "
            "co-requisites and the credit limit. Call this before saying whether a course can be "
            "taken — never answer from memory."
        ),
        parameters={"course_code": "e.g. INF451", "selected_codes": "optional current selection"},
    ),
    ToolSpec(
        name="explain_locked_course",
        description="Why a course is locked, naming the missing prerequisite by code and title.",
        parameters={"course_code": "e.g. INF451"},
    ),
    ToolSpec(
        name="recommend_courses",
        description=(
            "Rank courses for this student, best first, each with the signals that produced its "
            "rank. Use those signals as the explanation; do not invent a different one."
        ),
        parameters={"limit": "how many to return, default 5"},
    ),
    ToolSpec(
        name="detect_conflicts",
        description="Find overlapping sections in a selection of section ids.",
        parameters={"section_ids": "list of section ids, e.g. ['INF351-01N']"},
    ),
    ToolSpec(
        name="build_timetable",
        description=(
            "Build conflict-free timetables (one lecture and one practice per course), ranked by "
            "the student's preferences. If none exists the result names the blocking pair of "
            "sections. Never construct a schedule yourself."
        ),
        parameters={
            "course_codes": "courses to schedule",
            "earliest_start": "optional, e.g. '10:00'",
            "preferred_free_days": "optional, e.g. ['friday']",
        },
    ),
    ToolSpec(
        name="update_preferences",
        description="Store a change to the student's scheduling preferences.",
        parameters={"earliest_start": "optional", "preferred_free_days": "optional"},
    ),
]


class ToolRegistry:
    """Dispatches a tool call into the application services.

    Domain exceptions are translated into the four statuses here, so no tool has to remember the
    mapping and no tool can accidentally raise into the model loop.
    """

    def __init__(
        self,
        catalog: Optional[CatalogService] = None,
        eligibility: Optional[EligibilityService] = None,
        timetable: Optional[TimetableService] = None,
        recommendations: Optional[RecommendationService] = None,
    ) -> None:
        self._catalog = catalog or CatalogService()
        self._eligibility = eligibility or EligibilityService(self._catalog)
        self._timetable = timetable or TimetableService(self._catalog)
        self._recommendations = recommendations or RecommendationService(self._catalog)

        self._handlers: Dict[str, Callable[..., ToolResult]] = {
            "get_available_courses": self.get_available_courses,
            "get_course_details": self.get_course_details,
            "get_prerequisites": self.get_prerequisites,
            "check_eligibility": self.check_eligibility,
            "explain_locked_course": self.explain_locked_course,
            "recommend_courses": self.recommend_courses,
            "detect_conflicts": self.detect_conflicts,
            "build_timetable": self.build_timetable,
            "update_preferences": self.update_preferences,
        }

    @property
    def names(self) -> List[str]:
        return sorted(self._handlers)

    def call(self, name: str, **arguments: Any) -> ToolResult:
        handler = self._handlers.get(name)
        if handler is None:
            return ToolResult.invalid(name, f"there is no tool called {name}")
        try:
            return handler(**arguments)
        except TypeError as exc:
            return ToolResult.invalid(name, f"wrong arguments for {name}: {exc}")
        except DataUnavailableError as exc:
            return ToolResult.insufficient_data(name, exc.message, **exc.details)
        except NotFoundError as exc:
            return ToolResult.insufficient_data(name, exc.message, **exc.details)
        except BytanError as exc:
            return ToolResult.failed(name, exc.message, **exc.details)

    # --- catalog -------------------------------------------------------------

    def get_available_courses(self, search: Optional[str] = None, limit: int = 20) -> ToolResult:
        courses, total = self._catalog.list_courses(search=search, limit=limit)
        return ToolResult.success(
            "get_available_courses",
            {
                "courses": [CourseRead.from_domain(c).model_dump(mode="json") for c in courses],
                "total": total,
            },
        )

    def get_course_details(self, course_code: str) -> ToolResult:
        course = self._catalog.get_course(course_code)
        rule = self._catalog.catalog().rule(course_code)
        sections = self._catalog.sections_for(course_code)
        return ToolResult.success(
            "get_course_details",
            {
                "course": CourseRead.from_domain(course).model_dump(mode="json"),
                "sections": [SectionRead.from_domain(s).model_dump(mode="json") for s in sections],
                "requires": list(rule.requires),
                "corequires": list(rule.corequires),
            },
        )

    def get_prerequisites(self, course_code: str) -> ToolResult:
        self._catalog.get_course(course_code)
        rule = self._catalog.catalog().rule(course_code)
        return ToolResult.success(
            "get_prerequisites",
            {
                "course_code": course_code,
                "requires": list(rule.requires),
                "corequires": list(rule.corequires),
            },
        )

    # --- eligibility ---------------------------------------------------------

    def check_eligibility(
        self,
        course_code: str,
        student_id: Optional[str] = None,
        selected_codes: Optional[List[str]] = None,
    ) -> ToolResult:
        result = self._eligibility.check(
            course_code, student_id=student_id, selected_codes=selected_codes or ()
        )
        return ToolResult.success(
            "check_eligibility", EligibilityRead.from_domain(result).model_dump(mode="json")
        )

    def explain_locked_course(
        self, course_code: str, student_id: Optional[str] = None
    ) -> ToolResult:
        result = self._eligibility.check(course_code, student_id=student_id)
        if result.eligible:
            return ToolResult.success(
                "explain_locked_course",
                {"course_code": course_code, "locked": False, "reasons": []},
            )
        return ToolResult.success(
            "explain_locked_course",
            {
                "course_code": course_code,
                "locked": True,
                "missing_prerequisites": list(result.missing_prerequisites),
                "reasons": [r.message for r in result.blocking_reasons],
            },
        )

    # --- recommendations -----------------------------------------------------

    def recommend_courses(
        self, student_id: Optional[str] = None, limit: int = 5, include_ineligible: bool = False
    ) -> ToolResult:
        items = self._recommendations.recommend(
            student_id=student_id, limit=limit, include_ineligible=include_ineligible
        )
        return ToolResult.success(
            "recommend_courses",
            {
                "recommendations": [
                    RecommendationRead.from_domain(r).model_dump(mode="json") for r in items
                ]
            },
        )

    # --- timetable -----------------------------------------------------------

    def detect_conflicts(self, section_ids: List[str]) -> ToolResult:
        if not section_ids:
            return ToolResult.invalid("detect_conflicts", "section_ids must not be empty")
        conflicts = self._timetable.detect_conflicts(list(section_ids))
        return ToolResult.success(
            "detect_conflicts",
            {
                "has_conflict": bool(conflicts),
                "conflicts": [
                    ConflictRead.from_domain(c).model_dump(mode="json") for c in conflicts
                ],
            },
        )

    def build_timetable(
        self,
        course_codes: List[str],
        earliest_start: Optional[str] = None,
        latest_end: Optional[str] = None,
        preferred_free_days: Optional[List[str]] = None,
        limit: int = 3,
    ) -> ToolResult:
        if not course_codes:
            return ToolResult.invalid("build_timetable", "course_codes must not be empty")
        try:
            preferences = Preferences(
                earliest_start=_parse_time(earliest_start),
                latest_end=_parse_time(latest_end),
                preferred_free_days=tuple(Weekday(d) for d in (preferred_free_days or [])),
            )
        except ValueError as exc:
            return ToolResult.invalid("build_timetable", f"bad preference value: {exc}")

        result = self._timetable.build(list(course_codes), preferences, limit=limit)
        return ToolResult.success(
            "build_timetable", BuildTimetableResponse.from_domain(result).model_dump(mode="json")
        )

    # --- preferences ---------------------------------------------------------

    def update_preferences(self, **preferences: Any) -> ToolResult:
        """Echo back the accepted preference change.

        Persisting it is the orchestrator's job — the tool stays a pure translation so an eval can
        assert what the model asked for without a store in the way.
        """

        return ToolResult.success("update_preferences", {"preferences": preferences})


def _parse_time(value: Optional[str]):
    if not value:
        return None
    hours, minutes = value.split(":")
    from datetime import time as _time

    return _time(int(hours), int(minutes))
