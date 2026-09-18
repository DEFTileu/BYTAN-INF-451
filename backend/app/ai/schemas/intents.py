"""Intent extraction.

``Intent`` is a closed enum: the set of things BYTAN can do is finite and known. A request that
does not map to one becomes ``UNSUPPORTED``, which the assistant answers honestly — never the
nearest-looking tool.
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
    #: The request is outside what BYTAN can do. Say so; do not approximate.
    UNSUPPORTED = "unsupported"


class IntentExtraction(BaseModel):
    """What the model extracted from one user message.

    Note what is **absent**: no ``is_eligible``, no ``completed_courses``, no course facts.
    Extraction captures what the student said they want. What is true comes from tools.
    """

    model_config = ConfigDict(extra="forbid")

    intent: Intent
    course_codes: List[str] = Field(
        default_factory=list, description="Course codes the student named, normalized upper-case."
    )
    section_ids: List[str] = Field(default_factory=list)
    preferences: Optional[PreferencesDelta] = None
