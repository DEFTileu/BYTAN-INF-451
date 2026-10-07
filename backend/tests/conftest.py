from __future__ import annotations

from collections.abc import Iterator
from datetime import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401 - importing registers every table on Base.metadata
from app.db.base import Base
from app.db.session import get_session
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


@pytest.fixture(autouse=True)
def isolated_sdu_cache(monkeypatch):
    from app.repositories.sdu_platform.cache import SessionDataCache

    monkeypatch.setattr(
        "app.repositories.sdu_platform.repository.session_data_cache", SessionDataCache()
    )


@pytest.fixture(scope="session")
def repository() -> FixtureRepository:
    """The committed synthetic dataset: no database, no network."""

    return FixtureRepository()


@pytest.fixture(scope="session")
def catalog(repository: FixtureRepository) -> Catalog:
    return repository.catalog()


@pytest.fixture(scope="session")
def student(repository: FixtureRepository) -> Student:
    return repository.default_student()


@pytest.fixture(scope="session")
def test_db_engine() -> Engine:
    """An in-memory SQLite database for the story that write — accounts, for now.

    A single shared connection (``StaticPool``) so every session in the process sees the same
    in-memory database; a fresh ``:memory:`` database per connection would look empty to anyone
    but the connection that created it.
    """

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    return engine


@pytest.fixture
def client(test_db_engine: Engine) -> Iterator[TestClient]:
    """A fresh ``TestClient`` per test function.

    ``test_db_engine`` (the in-memory SQLite database) is session-scoped and shared, which is why
    account tests use distinct emails per test — that part is fine, rows never need to disappear
    between tests. But ``TestClient`` wraps an ``httpx`` client with its own cookie jar, and
    BYTAN-13's session cookie is exactly the kind of state that jar was never meant to carry
    across unrelated tests: a session-scoped client would let a login in one test leak a valid
    cookie into the next test's "no session" assertions. Function scope gives every test a clean
    cookie jar while still sharing the underlying database.
    """

    test_session_factory = sessionmaker(
        bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True
    )

    def _override_get_session() -> Iterator[Session]:
        session = test_session_factory()
        try:
            yield session
        finally:
            session.close()

    # Every other endpoint reads fixtures/synthetic/ and never touches this override.
    fastapi_app.dependency_overrides[get_session] = _override_get_session
    try:
        with TestClient(fastapi_app) as test_client:
            yield test_client
    finally:
        fastapi_app.dependency_overrides.pop(get_session, None)


# --- small hand-built catalogs -----------------------------------------------
# Minimal worlds where one behaviour is the only thing that can explain a failure.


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
