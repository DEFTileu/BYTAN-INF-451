"""Identity-free registration context shared by the UI and future model tools."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.catalog import CourseRead
from app.schemas.timetable import PreferencesRequest


class RegistrationStudentRead(BaseModel):
    program: Optional[str]
    year: int
    credit_limit: Optional[int]
    credit_limit_known: bool
    passed_codes: List[str]
    failed_codes: List[str]
    study_plan: List[str]
    interests: List[str]


class DataGapRead(BaseModel):
    field: str
    message: str
    course_codes: List[str] = Field(default_factory=list)
    section_ids: List[str] = Field(default_factory=list)


class RegistrationContextRead(BaseModel):
    source: Literal["fixture", "stored", "sdu"]
    student: RegistrationStudentRead
    prerequisites_known: bool
    offered_courses: List[CourseRead]
    section_count: int
    preferences: PreferencesRequest
    missing_data: List[DataGapRead]


class RegistrationToolRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    arguments: Dict[str, Any] = Field(default_factory=dict)


class RegistrationToolSpecRead(BaseModel):
    name: str
    description: str
    parameters: Dict[str, Any]
    result_schema: Dict[str, Any]
