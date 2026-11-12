"""Intent extraction.

Legacy: the production taxonomy is ``AssistantPlan`` (``assistant_plan.py``). This enum serves only
the legacy ``Assistant`` class and its evals.

``Intent`` is a closed enum; anything outside it is ``UNSUPPORTED``, answered honestly rather than
routed to the nearest-looking tool.
"""

from __future__ import annotations

from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.ai.schemas.conversation import PreferencesDelta


class Intent(str, Enum):
    LIST_COURSES = "list_courses"
    COURSE_DETAILS = "course_details"
    CHECK_ELIGIBILITY = "check_eligibility"
    EXPLAIN_LOCKED_COURSE = "explain_locked_course"
    RECOMMEND_COURSES = "recommend_courses"
    DETECT_CONFLICTS = "detect_conflicts"
    BUILD_TIMETABLE = "build_timetable"
    UPDATE_PREFERENCES = "update_preferences"
    #: Outside what BYTAN can do. Say so; do not approximate.
    UNSUPPORTED = "unsupported"


class IntentExtraction(BaseModel):
    """What the model extracted from one message.

    Deliberately carries no academic facts: extraction captures what the student wants, tools
    establish what is true.
    """

    model_config = ConfigDict(extra="forbid")

    intent: Intent
    course_codes: List[str] = Field(
        default_factory=list, description="Course codes the student named, normalized upper-case."
    )
    section_ids: List[str] = Field(default_factory=list)
    preferences: Optional[PreferencesDelta] = None
