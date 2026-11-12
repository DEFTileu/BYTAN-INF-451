"""Timetable API models."""

from __future__ import annotations

from datetime import datetime, time
from typing import List, Mapping, Optional

from pydantic import BaseModel, Field, field_validator

from app.domain.models import Preferences, Weekday
from app.domain.timetable import (
    BlockingCourseSet,
    BlockingPair,
    Conflict,
    ScoredTimetable,
    SectionAlternatives,
    TimetableSearchResult,
)
from app.domain.timetable.solver import PreferenceScore
from app.schemas.catalog import SectionRead, TimeSlotRead


class ConflictRead(BaseModel):
    first_section_id: str
    second_section_id: str
    first_slot: TimeSlotRead
    second_slot: TimeSlotRead
    description: str

    @classmethod
    def from_domain(cls, conflict: Conflict) -> ConflictRead:
        return cls(
            first_section_id=conflict.first_section_id,
            second_section_id=conflict.second_section_id,
            first_slot=TimeSlotRead.from_domain(conflict.first_slot),
            second_slot=TimeSlotRead.from_domain(conflict.second_slot),
            description=conflict.describe(),
        )


class ConflictCheckRequest(BaseModel):
    section_ids: List[str] = Field(min_length=1)


class SectionAlternativesRead(BaseModel):
    section_id: str = Field(description="The selected section that is in a conflict.")
    course_code: str
    kind: str = Field(description='"N" lecture, "P" practice, "L" lab.')
    alternatives: List[SectionRead] = Field(
        default_factory=list,
        description="Sections of the same course and kind with a free seat that overlap no "
        "other selected section.",
    )
    unverified_section_ids: List[str] = Field(
        default_factory=list,
        description="Same-course sections that may fit but have no meeting times or no reported "
        "capacity, so they are not offered. Empty alternatives mean nothing fits only when this "
        "is empty too.",
    )

    @classmethod
    def from_domain(
        cls,
        found: SectionAlternatives,
        seats_fetched_at: Optional[Mapping[str, datetime]] = None,
    ) -> SectionAlternativesRead:
        seen = seats_fetched_at or {}
        return cls(
            section_id=found.section_id,
            course_code=found.course_code,
            kind=found.kind.value,
            alternatives=[
                SectionRead.from_domain(s, seen.get(s.course_code)) for s in found.alternatives
            ],
            unverified_section_ids=list(found.unverified),
        )


class ConflictCheckResponse(BaseModel):
    has_conflict: bool
    conflicts: List[ConflictRead] = []
    alternatives: List[SectionAlternativesRead] = Field(
        default_factory=list,
        description="Replacement sections for every section involved in a conflict.",
    )


class PreferencesRequest(BaseModel):
    """Soft preferences plus one hard constraint.

    ``preferred_free_days`` is soft: it only orders feasible timetables and can never make an
    infeasible one work. ``required_free_days`` is hard: any section meeting on one of those
    weekdays is excluded from consideration outright, even if that leaves a requested course with
    no usable section (it will then show up in ``unavailable_courses``).
    """

    earliest_start: Optional[time] = Field(default=None, description='e.g. "10:00"')
    latest_end: Optional[time] = None
    preferred_free_days: List[Weekday] = Field(
        default_factory=list,
        description='Soft. Weekday names, e.g. ["friday"]. Ranks timetables; never excludes one.',
    )
    required_free_days: List[Weekday] = Field(
        default_factory=list,
        description='Hard. Weekday names, e.g. ["wednesday"]. Sections meeting on these days are '
        "never offered, even if that makes a course unavailable.",
    )
    preferred_instructors: List[str] = Field(default_factory=list)

    def to_domain(self) -> Preferences:
        return Preferences(
            earliest_start=self.earliest_start,
            latest_end=self.latest_end,
            preferred_free_days=tuple(Weekday(day) for day in self.preferred_free_days),
            required_free_days=tuple(Weekday(day) for day in self.required_free_days),
            preferred_instructors=tuple(self.preferred_instructors),
        )


class PreferenceScoreRead(BaseModel):
    signal: str
    satisfied: bool
    weight: float
    contribution: float
    detail: str

    @classmethod
    def from_domain(cls, score: PreferenceScore) -> PreferenceScoreRead:
        return cls(
            signal=score.signal,
            satisfied=score.satisfied,
            weight=score.weight,
            contribution=score.contribution,
            detail=score.detail,
        )


class TimetableRead(BaseModel):
    score: float
    sections: List[SectionRead]
    scores: List[PreferenceScoreRead] = Field(
        default_factory=list,
        description="Per-preference breakdown. This is what the UI renders as "
        '"why this one ranked first" — do not build a second explanation.',
    )

    @classmethod
    def from_domain(
        cls,
        timetable: ScoredTimetable,
        seats_fetched_at: Optional[Mapping[str, datetime]] = None,
    ) -> TimetableRead:
        seen = seats_fetched_at or {}
        return cls(
            score=timetable.score,
            sections=[
                SectionRead.from_domain(s, seen.get(s.course_code)) for s in timetable.sections
            ],
            scores=[PreferenceScoreRead.from_domain(s) for s in timetable.scores],
        )


class BlockingPairRead(BaseModel):
    first_section_id: str
    second_section_id: str
    first_course: str
    second_course: str
    explanation: str

    @classmethod
    def from_domain(cls, pair: BlockingPair) -> BlockingPairRead:
        return cls(
            first_section_id=pair.first_section_id,
            second_section_id=pair.second_section_id,
            first_course=pair.first_course,
            second_course=pair.second_course,
            explanation=pair.explanation,
        )


class BlockingCourseSetRead(BaseModel):
    courses: List[str] = Field(
        description="Course codes, sorted. Together they cannot be scheduled; every smaller "
        "group of them can."
    )
    explanation: str

    @classmethod
    def from_domain(cls, blocking: BlockingCourseSet) -> BlockingCourseSetRead:
        return cls(courses=list(blocking.courses), explanation=blocking.explanation)


class BuildTimetableRequest(BaseModel):
    course_codes: List[str] = Field(min_length=1)
    preferences: Optional[PreferencesRequest] = None
    limit: int = Field(default=5, ge=1, le=20)

    @field_validator("course_codes")
    @classmethod
    def _unique_courses(cls, value: List[str]) -> List[str]:
        if len(value) != len(set(value)):
            raise ValueError("course_codes must be unique")
        return value


SECTION_CONSTRUCTION_ASSUMPTION = (
    "One section per offered kind; SDU requirements and permitted pairings are unverified."
)


class BuildTimetableResponse(BaseModel):
    """Zero timetables is a successful answer; read the blocking pairs and course sets."""

    found: bool
    section_combinations_verified: bool = Field(
        default=True,
        description="Whether component requirements and permitted pairings are known "
        "for this data source.",
    )
    construction_assumption: Optional[str] = None
    timetables: List[TimetableRead] = []
    blocking_pairs: List[BlockingPairRead] = Field(
        default_factory=list,
        description="Why no timetable exists: section groups where every option of one clashes "
        "with every option of the other.",
    )
    blocking_course_sets: List[BlockingCourseSetRead] = Field(
        default_factory=list,
        description="Why no timetable exists when no single pair explains it: the smallest "
        "groups of requested courses that cannot be scheduled together (ties listed in "
        "course-code order). Also filled for the remaining courses when some course is "
        "unavailable. May be empty even though no timetable exists when naming the set needs "
        "more search than the budget allows; that never changes search_complete.",
    )
    unavailable_courses: List[str] = Field(
        default_factory=list,
        description="Requested courses with no open section this semester. No timetable is "
        "built while any is listed.",
    )
    combinations_examined: int = Field(
        description="Section extensions tried by the timetable search itself. The search that "
        "names blocking_course_sets has its own budget and is not counted here.",
    )
    search_complete: bool = Field(
        default=True,
        description="True when the best results or infeasibility are proven within "
        "the search budget.",
    )
    search_limit_reached: bool = Field(
        default=False,
        description="True when unexplored alternatives remain after the search budget "
        "is exhausted.",
    )

    @classmethod
    def from_domain(
        cls,
        result: TimetableSearchResult,
        *,
        section_combinations_verified: bool = True,
        seats_fetched_at: Optional[Mapping[str, datetime]] = None,
    ) -> BuildTimetableResponse:
        return cls(
            found=result.found,
            section_combinations_verified=section_combinations_verified,
            construction_assumption=None
            if section_combinations_verified
            else SECTION_CONSTRUCTION_ASSUMPTION,
            timetables=[TimetableRead.from_domain(t, seats_fetched_at) for t in result.timetables],
            blocking_pairs=[BlockingPairRead.from_domain(p) for p in result.blocking_pairs],
            blocking_course_sets=[
                BlockingCourseSetRead.from_domain(c) for c in result.blocking_course_sets
            ],
            unavailable_courses=list(result.unavailable_courses),
            combinations_examined=result.combinations_examined,
            search_complete=result.search_complete,
            search_limit_reached=result.search_limit_reached,
        )
