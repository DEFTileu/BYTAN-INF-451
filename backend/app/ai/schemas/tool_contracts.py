"""Validated tool arguments and successful outputs. No identity is a tool argument."""

from __future__ import annotations

import re
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.ai.schemas.conversation import PreferencesDelta
from app.schemas.catalog import CourseRead, SectionRead
from app.schemas.eligibility import EligibilityCheckResponse, EligibilityRead
from app.schemas.recommendations import RecommendationRead
from app.schemas.timetable import ConflictCheckResponse, PreferencesRequest


class ToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator(
        "course_code", "course_codes", "selected_codes", check_fields=False, mode="before"
    )
    @classmethod
    def normalize_codes(cls, value):
        def normalize(code):
            if not isinstance(code, str):
                raise ValueError("course code must be text")
            code = re.sub(r"\s+", "", code).upper()
            if not re.fullmatch(r"[A-Z][A-Z0-9_-]*\d[A-Z0-9_-]*", code) or len(code) > 40:
                raise ValueError("invalid course code")
            return code

        if isinstance(value, list):
            codes = [normalize(code) for code in value]
            if len(set(codes)) != len(codes):
                raise ValueError("duplicate course codes")
            return codes
        return normalize(value)


class ListCoursesInput(ToolInput):
    search: Optional[str] = Field(default=None, max_length=100)
    limit: int = Field(default=20, ge=1, le=50, strict=True)
    offset: int = Field(default=0, ge=0, strict=True)


class CourseInput(ToolInput):
    course_code: str


class EligibilityInput(CourseInput):
    selected_codes: List[str] = Field(default_factory=list, max_length=50)


class SelectionInput(ToolInput):
    course_codes: List[str] = Field(min_length=1, max_length=50)


class RecommendationInput(ToolInput):
    limit: int = Field(default=5, ge=1, le=50, strict=True)
    include_ineligible: bool = Field(default=False, strict=True)
    remaining_credits: Optional[int] = Field(default=None, ge=0, strict=True)


class ConflictsInput(ToolInput):
    section_ids: List[str] = Field(min_length=1, max_length=150)

    @field_validator("section_ids")
    @classmethod
    def validate_sections(cls, values):
        if any(not value or len(value) > 80 for value in values) or len(set(values)) != len(values):
            raise ValueError("section IDs must be nonempty, unique, and at most 80 characters")
        return values


class TimetableInput(SelectionInput, PreferencesRequest):
    limit: int = Field(default=3, ge=1, le=20, strict=True)


class PreferenceInput(PreferencesDelta):
    pass


class CoursesOutput(BaseModel):
    courses: List[CourseRead]
    total: int
    limit: int
    offset: int


class PrerequisitesOutput(BaseModel):
    course_code: str
    requires: List[str]
    corequires: List[str]


class CourseOutput(BaseModel):
    course: CourseRead
    sections: List[SectionRead]
    prerequisites_known: bool
    requires: Optional[List[str]]
    corequires: Optional[List[str]]


class LockedOutput(BaseModel):
    course_code: str
    locked: bool
    missing_prerequisites: List[str] = Field(default_factory=list)
    reasons: List[str] = Field(default_factory=list)


class RecommendationsOutput(BaseModel):
    recommendations: List[RecommendationRead]


class CandidateRead(BaseModel):
    course_code: str
    origin: str
    in_study_plan: bool
    open_section_count: int
    eligibility: EligibilityRead


class ExcludedRead(BaseModel):
    course_code: str
    reasons: List[str]


class CandidatesOutput(BaseModel):
    candidates: List[CandidateRead]
    excluded: List[ExcludedRead]


class PreferencesOutput(BaseModel):
    preferences: PreferenceInput


__all__ = ["ConflictCheckResponse", "EligibilityCheckResponse"]
