"""Bounded intent extraction; contains no academic verdicts."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


class AssistantPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    intent: Literal[
        "list_courses",
        "list_sections",
        "check_eligibility",
        "build_timetable",
        "check_draft",
        "unsupported",
    ]
