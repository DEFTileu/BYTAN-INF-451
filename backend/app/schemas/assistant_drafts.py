"""Persistent, account-owned registration plans and deterministic checks."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.catalog import SectionRead
from app.schemas.eligibility import EligibilityRead
from app.schemas.timetable import (
    BuildTimetableResponse,
    ConflictRead,
    PreferencesRequest,
    SectionAlternativesRead,
)

CourseCode = Annotated[str, Field(min_length=1, max_length=32, pattern=r"^[A-Z0-9]+$")]
SectionId = Annotated[str, Field(min_length=1, max_length=64)]


class DraftInput(BaseModel):
    @field_validator("preferences", check_fields=False)
    @classmethod
    def bounded_preferences(cls, value):
        if value is None:
            return value
        if len(value.preferred_free_days) > 6 or len(value.required_free_days) > 6:
            raise ValueError("at most six weekdays per preference")
        if len(value.preferred_instructors) > 20 or any(
            len(name) > 120 for name in value.preferred_instructors
        ):
            raise ValueError("at most twenty instructors with names up to 120 characters")
        if value.earliest_start and value.latest_end and value.earliest_start >= value.latest_end:
            raise ValueError("latest_end must be after earliest_start")
        return value


class AssistantDraftCreate(DraftInput):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=100)
    course_codes: list[CourseCode] = Field(default_factory=list, max_length=20)
    section_ids: list[SectionId] = Field(default_factory=list, max_length=60)
    preferences: PreferencesRequest = Field(default_factory=PreferencesRequest)
    note: str = Field(default="", max_length=500)

    @field_validator("title")
    @classmethod
    def nonblank_title(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("title must not be blank")
        return value.strip()

    @field_validator("course_codes", "section_ids")
    @classmethod
    def unique_values(cls, values: list[str]) -> list[str]:
        if len(values) != len(set(values)):
            raise ValueError("values must be unique")
        return values


class AssistantDraftUpdate(DraftInput):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1)
    title: Optional[str] = Field(default=None, min_length=1, max_length=100)
    course_codes: Optional[list[CourseCode]] = Field(default=None, max_length=20)
    section_ids: Optional[list[SectionId]] = Field(default=None, max_length=60)
    preferences: Optional[PreferencesRequest] = None
    note: Optional[str] = Field(default=None, max_length=500)

    @field_validator("title")
    @classmethod
    def nonblank_title(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not value.strip():
            raise ValueError("title must not be blank")
        return value.strip() if value is not None else value

    @field_validator("course_codes", "section_ids")
    @classmethod
    def unique_values(cls, values: Optional[list[str]]) -> Optional[list[str]]:
        if values is not None and len(values) != len(set(values)):
            raise ValueError("values must be unique")
        return values


class AssistantDraftSummary(BaseModel):
    id: str
    title: str
    revision: int
    updated_at: datetime
    data_source: Literal["fixture", "live"]


class AssistantDraftList(BaseModel):
    items: list[AssistantDraftSummary]


class DraftSectionKind(BaseModel):
    course_code: str
    kind: str


class AssistantDraftValidation(BaseModel):
    valid: bool
    complete: bool
    prerequisites_known: bool = True
    section_combination_known: bool = True
    conflicts: list[ConflictRead] = Field(default_factory=list)
    conflict_alternatives: list[SectionAlternativesRead] = Field(
        default_factory=list,
        description="Replacement sections for every selected section that is in a conflict.",
    )
    missing_schedule_section_ids: list[str] = Field(default_factory=list)
    missing_kinds: list[DraftSectionKind] = Field(default_factory=list)
    duplicate_kinds: list[DraftSectionKind] = Field(default_factory=list)
    full_section_ids: list[str] = Field(default_factory=list)
    unknown_capacity_section_ids: list[str] = Field(default_factory=list)
    required_free_day_section_ids: list[str] = Field(default_factory=list)
    unavailable_courses: list[str] = Field(default_factory=list)
    eligibility: list[EligibilityRead] = Field(default_factory=list)


class AssistantDraftRead(AssistantDraftSummary):
    course_codes: list[str]
    section_ids: list[str]
    preferences: PreferencesRequest
    note: str
    sections: list[SectionRead]
    sections_fetched_at: dict[str, datetime] = Field(
        default_factory=dict, description="BYTAN receipt times; upstream data may itself be cached."
    )
    missing_section_ids: list[str] = Field(default_factory=list)
    validation: AssistantDraftValidation


class AssistantDraftBuildRequest(BaseModel):
    revision: int = Field(ge=1)
    limit: int = Field(default=5, ge=1, le=20)


class AssistantDraftBuildResponse(BaseModel):
    draft: AssistantDraftRead
    alternatives: BuildTimetableResponse
