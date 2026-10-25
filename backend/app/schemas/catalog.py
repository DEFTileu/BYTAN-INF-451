"""Catalog API models."""

from __future__ import annotations

from datetime import datetime, time
from typing import List, Optional

from pydantic import BaseModel, Field

from app.domain.models import Course, Section, TimeSlot


class TimeSlotRead(BaseModel):
    weekday: str
    start: time
    end: time = Field(description="Exclusive: 10:00-11:00 and 11:00-12:00 do not conflict.")
    room: Optional[str] = None

    @classmethod
    def from_domain(cls, slot: TimeSlot) -> TimeSlotRead:
        return cls(weekday=slot.weekday.value, start=slot.start, end=slot.end, room=slot.room)


class SectionRead(BaseModel):
    id: str
    course_code: str
    kind: str = Field(description='"N" for a lecture section, "P" for a practice section.')
    number: str
    instructor: Optional[str] = None
    capacity: int
    enrolled: int
    free_seats: int
    slots: List[TimeSlotRead] = []
    seats_fetched_at: Optional[datetime] = Field(
        default=None,
        description=(
            "When BYTAN fetched this section's seat counts from the data source. Null when the "
            "source has no snapshot time (demo data). Seats can change after this moment."
        ),
    )

    @classmethod
    def from_domain(
        cls, section: Section, seats_fetched_at: Optional[datetime] = None
    ) -> SectionRead:
        return cls(
            id=section.id,
            course_code=section.course_code,
            kind=section.kind.value,
            number=section.number,
            instructor=section.instructor,
            capacity=section.capacity,
            enrolled=section.enrolled,
            free_seats=section.free_seats,
            slots=[TimeSlotRead.from_domain(s) for s in section.slots],
            seats_fetched_at=seats_fetched_at,
        )


class CourseRead(BaseModel):
    code: str
    title: str
    credits: int
    kind: str = Field(description='"mandatory" or "elective" for the student\'s program.')
    department: Optional[str] = None

    @classmethod
    def from_domain(cls, course: Course) -> CourseRead:
        return cls(
            code=course.code,
            title=course.title,
            credits=course.credits,
            kind=course.kind.value,
            department=course.department,
        )


class CourseDetailRead(CourseRead):
    sections: List[SectionRead] = []
    requires: Optional[List[str]] = Field(
        default_factory=list, description="Null when prerequisite rules are unknown."
    )
    corequires: Optional[List[str]] = Field(
        default_factory=list, description="Null when co-requisite rules are unknown."
    )
    prerequisites_known: bool = Field(
        default=True, description="False when the source did not provide prerequisite policy."
    )


class CourseListItemRead(CourseRead):
    """A catalog row: the course plus its sections, so the list page needs one request."""

    sections: List[SectionRead] = Field(
        description=(
            'Lecture ("N") sections first, then practice ("P"), each by section number; '
            "each section's slots run Monday to Saturday, then by start time. "
            "An empty list means no sections are offered for this course this semester; "
            "the course is still listed."
        ),
    )


class CourseListResponse(BaseModel):
    items: List[CourseListItemRead]
    total: int
    limit: int
    offset: int


class SectionSnapshotRead(BaseModel):
    sections: List[SectionRead]
    fetched_at: Optional[datetime] = Field(
        default=None, description="When these sections were fetched; null for demo data."
    )
