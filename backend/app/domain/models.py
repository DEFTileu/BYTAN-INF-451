"""Domain model: frozen dataclasses, no I/O and no framework.

Persistence models live in ``app.models``, API models in ``app.schemas``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import time
from enum import Enum
from typing import Dict, FrozenSet, Optional, Tuple


class Weekday(str, Enum):
    MONDAY = "monday"
    TUESDAY = "tuesday"
    WEDNESDAY = "wednesday"
    THURSDAY = "thursday"
    FRIDAY = "friday"
    SATURDAY = "saturday"


class SectionKind(str, Enum):
    """At SDU a course is taken as a lecture section, a practice section, and — where the course
    offers one — a lab section."""

    LECTURE = "N"
    PRACTICE = "P"
    LAB = "L"


# Declaration order is the order a course is taken, and the order sections are listed in. A fourth
# kind added to the enum above is ordered last without touching anything here.
KIND_ORDER = {kind: index for index, kind in enumerate(SectionKind)}


class CourseKind(str, Enum):
    MANDATORY = "mandatory"
    ELECTIVE = "elective"


@dataclass(frozen=True)
class TimeSlot:
    """One meeting of a section. ``end`` is exclusive: 10:00-11:00 and 11:00-12:00 do not clash."""

    weekday: Weekday
    start: time
    end: time
    room: Optional[str] = None

    def __post_init__(self) -> None:
        if self.start >= self.end:
            raise ValueError(f"time slot ends before it starts: {self.start}–{self.end}")

    def overlaps(self, other: TimeSlot) -> bool:
        if self.weekday != other.weekday:
            return False
        return self.start < other.end and other.start < self.end

    @property
    def duration_minutes(self) -> int:
        return (self.end.hour * 60 + self.end.minute) - (self.start.hour * 60 + self.start.minute)


@dataclass(frozen=True)
class Section:
    id: str
    course_code: str
    kind: SectionKind
    number: str
    slots: Tuple[TimeSlot, ...] = ()
    instructor: Optional[str] = None
    capacity: int = 0
    enrolled: int = 0

    @property
    def free_seats(self) -> int:
        return max(0, self.capacity - self.enrolled)

    @property
    def is_full(self) -> bool:
        return self.free_seats == 0

    def overlaps(self, other: Section) -> bool:
        return any(a.overlaps(b) for a in self.slots for b in other.slots)


@dataclass(frozen=True)
class Course:
    code: str
    title: str
    credits: int
    kind: CourseKind = CourseKind.ELECTIVE
    department: Optional[str] = None


@dataclass(frozen=True)
class CompletedCourse:
    code: str
    grade: Optional[str] = None
    passed: bool = True


@dataclass(frozen=True)
class Student:
    """``id`` is a pseudonymous handle, never a real SDU student number."""

    id: str
    program: Optional[str]
    year: int
    credit_limit: Optional[int]
    completed: Tuple[CompletedCourse, ...] = ()
    study_plan: Tuple[str, ...] = ()
    interests: Tuple[str, ...] = ()
    credit_limit_known: bool = True

    @property
    def passed_codes(self) -> FrozenSet[str]:
        return frozenset(c.code for c in self.completed if c.passed)

    @property
    def attempted_codes(self) -> FrozenSet[str]:
        return frozenset(c.code for c in self.completed)

    @property
    def failed_codes(self) -> FrozenSet[str]:
        return frozenset(
            c.code
            for c in self.completed
            if not c.passed and c.grade != "IP" and c.code not in self.passed_codes
        )

    def attempt(self, course_code: str) -> Optional[CompletedCourse]:
        """The transcript row for ``course_code``, or ``None`` if the student never attempted it.

        The code-set properties above answer "did this pass?"; this answers "with what grade?",
        which is what a profile view and an explanation of a retake both need.

        A retake appears in the transcript twice. The passing attempt wins here, so the answer does
        not depend on row order — ``passed_codes`` already treats the course as passed.
        """

        attempts = [c for c in self.completed if c.code == course_code]
        if not attempts:
            return None
        for item in attempts:
            if item.passed:
                return item
        return attempts[0]


@dataclass(frozen=True)
class PrerequisiteRule:
    """``requires`` must already be passed; ``corequires`` may be taken in the same semester."""

    course_code: str
    requires: Tuple[str, ...] = ()
    corequires: Tuple[str, ...] = ()


@dataclass(frozen=True)
class Preferences:
    """What the student *wants* — and, separately, what they *require*.

    ``preferred_free_days`` is soft: it only orders feasible timetables, exactly like the other
    fields here. ``required_free_days`` is hard: a section that meets on one of those weekdays is
    never a candidate, even if that leaves a course with no usable section. Keep the two distinct —
    never fold one into the other.
    """

    earliest_start: Optional[time] = None
    latest_end: Optional[time] = None
    preferred_free_days: Tuple[Weekday, ...] = ()
    preferred_instructors: Tuple[str, ...] = ()
    max_credits: Optional[int] = None
    required_free_days: Tuple[Weekday, ...] = ()


@dataclass(frozen=True)
class Catalog:
    """A semester's offering, indexed for the engines."""

    courses: Dict[str, Course] = field(default_factory=dict)
    sections: Dict[str, Section] = field(default_factory=dict)
    prerequisites: Dict[str, PrerequisiteRule] = field(default_factory=dict)
    prerequisites_known: bool = True

    def course(self, code: str) -> Optional[Course]:
        return self.courses.get(code)

    def rule(self, code: str) -> PrerequisiteRule:
        return self.prerequisites.get(code, PrerequisiteRule(course_code=code))

    def sections_for(self, code: str, kind: Optional[SectionKind] = None) -> Tuple[Section, ...]:
        found = [s for s in self.sections.values() if s.course_code == code]
        if kind is not None:
            found = [s for s in found if s.kind == kind]
        return tuple(sorted(found, key=lambda s: (KIND_ORDER[s.kind], s.id)))
