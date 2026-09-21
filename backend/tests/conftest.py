from __future__ import annotations

from collections.abc import Iterator
from datetime import time

import pytest
from fastapi.testclient import TestClient

from app.domain.models import (
    Catalog,
    CompletedCourse,
    Course,
    CourseKind,
    PrerequisiteRule,
    Section,
    SectionKind,
    Student,
    TimeSlot,
    Weekday,
)
from app.main import app as fastapi_app
from app.repositories.fixtures import FixtureRepository


@pytest.fixture(scope="session")
def repository() -> FixtureRepository:
    """The committed synthetic dataset — no database, no network."""

    return FixtureRepository()


@pytest.fixture(scope="session")
def catalog(repository: FixtureRepository) -> Catalog:
    return repository.catalog()


@pytest.fixture(scope="session")
def student(repository: FixtureRepository) -> Student:
    return repository.default_student()


@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    with TestClient(fastapi_app) as test_client:
        yield test_client


# --- small hand-built catalogs -----------------------------------------------
# The fixture is a realistic semester. These are minimal worlds where one behaviour is the only
# thing that can explain a failure.


def slot(day: Weekday, start: str, end: str) -> TimeSlot:
    sh, sm = start.split(":")
    eh, em = end.split(":")
    return TimeSlot(weekday=day, start=time(int(sh), int(sm)), end=time(int(eh), int(em)))


def section(
    section_id: str,
    course_code: str,
    kind: SectionKind,
    *slots: TimeSlot,
    capacity: int = 30,
    enrolled: int = 0,
    instructor: str = "Instructor",
) -> Section:
    return Section(
        id=section_id,
        course_code=course_code,
        kind=kind,
        number=section_id[-2:],
        slots=tuple(slots),
        instructor=instructor,
        capacity=capacity,
        enrolled=enrolled,
    )


def tiny_catalog(*sections: Section, **rules: PrerequisiteRule) -> Catalog:
    courses = {
        s.course_code: Course(code=s.course_code, title=s.course_code, credits=5) for s in sections
    }
    return Catalog(
        courses=courses,
        sections={s.id: s for s in sections},
        prerequisites=dict(rules),
    )


@pytest.fixture
def simple_student() -> Student:
    return Student(
        id="test-student",
        program="Information Systems",
        year=3,
        credit_limit=15,
        completed=(CompletedCourse(code="A100", grade="A", passed=True),),
        study_plan=("B200",),
        interests=("Computer Science",),
    )


@pytest.fixture
def simple_catalog() -> Catalog:
    return Catalog(
        courses={
            "A100": Course(code="A100", title="Intro", credits=5, kind=CourseKind.MANDATORY),
            "B200": Course(code="B200", title="Middle", credits=6, kind=CourseKind.MANDATORY),
            "C300": Course(code="C300", title="Advanced", credits=6, kind=CourseKind.ELECTIVE),
            "D400": Course(code="D400", title="Capstone", credits=5, kind=CourseKind.MANDATORY),
        },
        sections={},
        prerequisites={
            "B200": PrerequisiteRule(course_code="B200", requires=("A100",)),
            "C300": PrerequisiteRule(course_code="C300", requires=("B200",)),
            "D400": PrerequisiteRule(course_code="D400", requires=("B200", "C300")),
        },
    )
