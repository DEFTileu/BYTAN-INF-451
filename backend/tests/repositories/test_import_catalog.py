from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401 - registers every table on Base.metadata
from app.core.config import get_settings
from app.db.base import Base
from app.models.catalog import CourseModel, SectionModel, TimeSlotModel
from app.scripts.import_catalog import import_catalog


@pytest.fixture
def engine() -> Iterator[Engine]:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def db_session(engine: Engine) -> Iterator[Session]:
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)
    session = factory()
    try:
        yield session
    finally:
        session.close()


def _write_fixture(
    directory: Path,
    *,
    courses: List[Dict[str, Any]],
    sections: List[Dict[str, Any]],
    prerequisites: Optional[List[Dict[str, Any]]] = None,
) -> None:
    (directory / "courses.json").write_text(json.dumps(courses), encoding="utf-8")
    (directory / "sections.json").write_text(json.dumps(sections), encoding="utf-8")
    (directory / "prerequisites.json").write_text(json.dumps(prerequisites or []), encoding="utf-8")


# --- Scenario 1: catalog import -----------------------------------------------


def test_import_catalog_matches_fixture_counts(db_session: Session) -> None:
    directory = get_settings().fixtures_dir
    course_count = len(json.loads((directory / "courses.json").read_text(encoding="utf-8")))
    section_count = len(json.loads((directory / "sections.json").read_text(encoding="utf-8")))

    report = import_catalog(db_session, directory)

    assert report.courses_imported == course_count
    assert report.sections_imported + len(report.sections_skipped) == section_count
    assert report.sections_skipped == []

    stored_courses = db_session.execute(select(CourseModel)).scalars().all()
    stored_sections = db_session.execute(select(SectionModel)).scalars().all()
    stored_slots = db_session.execute(select(TimeSlotModel)).scalars().all()
    assert len(stored_courses) == report.courses_imported
    assert len(stored_sections) == report.sections_imported
    assert len(stored_slots) == report.time_slots_imported


def test_import_catalog_is_idempotent(db_session: Session) -> None:
    directory = get_settings().fixtures_dir

    first = import_catalog(db_session, directory)
    second = import_catalog(db_session, directory)

    assert first.courses_imported == second.courses_imported
    assert first.sections_imported == second.sections_imported
    assert first.time_slots_imported == second.time_slots_imported
    assert first.prerequisite_edges_imported == second.prerequisite_edges_imported

    stored_courses = db_session.execute(select(CourseModel)).scalars().all()
    stored_sections = db_session.execute(select(SectionModel)).scalars().all()
    assert len(stored_courses) == second.courses_imported
    assert len(stored_sections) == second.sections_imported


# --- Scenario 2: invalid section -----------------------------------------------


def test_import_catalog_skips_section_with_no_time_slots(
    db_session: Session, tmp_path: Path
) -> None:
    _write_fixture(
        tmp_path,
        courses=[
            {"code": "TEST101", "title": "Test Course", "credits": 3, "kind": "elective"},
        ],
        sections=[
            {
                "id": "TEST101-01N",
                "course_code": "TEST101",
                "kind": "N",
                "number": "01",
                "capacity": 30,
                "enrolled": 0,
                "slots": [],
            },
            {
                "id": "TEST101-01P",
                "course_code": "TEST101",
                "kind": "P",
                "number": "01",
                "capacity": 25,
                "enrolled": 0,
                "slots": [
                    {"weekday": "monday", "start": "10:00", "end": "10:50", "room": "A1"},
                ],
            },
        ],
    )

    report = import_catalog(db_session, tmp_path)

    assert report.sections_imported == 1
    assert [section_id for section_id, _reason in report.sections_skipped] == ["TEST101-01N"]
    assert "slot" in report.sections_skipped[0][1].lower()

    stored_section_ids = {
        row.id for row in db_session.execute(select(SectionModel)).scalars().all()
    }
    assert "TEST101-01N" not in stored_section_ids
    assert "TEST101-01P" in stored_section_ids


def test_import_catalog_skips_section_with_missing_slots_key(
    db_session: Session, tmp_path: Path
) -> None:
    _write_fixture(
        tmp_path,
        courses=[
            {"code": "TEST200", "title": "Another Test", "credits": 4, "kind": "elective"},
        ],
        sections=[
            {
                "id": "TEST200-01N",
                "course_code": "TEST200",
                "kind": "N",
                "number": "01",
                "capacity": 20,
                "enrolled": 0,
                # no "slots" key at all
            },
        ],
    )

    report = import_catalog(db_session, tmp_path)

    assert report.sections_imported == 0
    assert [section_id for section_id, _reason in report.sections_skipped] == ["TEST200-01N"]
    stored_section_ids = {
        row.id for row in db_session.execute(select(SectionModel)).scalars().all()
    }
    assert "TEST200-01N" not in stored_section_ids


@pytest.mark.parametrize(
    "prerequisites",
    [
        [{"course_code": "UNKNOWN", "requires": []}],
        [{"course_code": "A", "requires": ["UNKNOWN"]}],
        [{"course_code": "A", "corequires": ["UNKNOWN"]}],
        [{"course_code": "A"}, {"course_code": "A"}],
        [{"course_code": "A", "requires": ["B", "B"]}],
        [{"course_code": "A", "corequires": ["B", "B"]}],
        [{"course_code": "A", "requires": ["A"]}],
        [{"course_code": "A", "requires": ["B"]}, {"course_code": "B", "requires": ["A"]}],
    ],
)
def test_invalid_graph_rejected_by_fixture_and_import_without_catalog_loss(
    db_session: Session, tmp_path: Path, prerequisites
) -> None:
    from app.repositories.fixtures import FixtureRepository

    import_catalog(db_session, get_settings().fixtures_dir)
    before = _stored_edges(db_session)
    before_courses = set(db_session.scalars(select(CourseModel.code)))
    _write_fixture(
        tmp_path,
        courses=[{"code": code, "title": code, "credits": 3} for code in ("A", "B")],
        sections=[],
        prerequisites=prerequisites,
    )
    with pytest.raises(ValueError):
        FixtureRepository(tmp_path).catalog()
    with pytest.raises(ValueError):
        import_catalog(db_session, tmp_path)
    assert _stored_edges(db_session) == before
    assert set(db_session.scalars(select(CourseModel.code))) == before_courses


def _stored_edges(session: Session):
    from app.models.catalog import PrerequisiteEdgeModel

    return {
        (edge.course_code, edge.required_code, edge.kind)
        for edge in session.scalars(select(PrerequisiteEdgeModel))
    }


def test_import_stores_direct_edges_and_reciprocal_corequisites(
    db_session: Session, tmp_path: Path
):
    _write_fixture(
        tmp_path,
        courses=[{"code": code, "title": code, "credits": 3} for code in ("A", "B", "C")],
        sections=[],
        prerequisites=[
            {"course_code": "A", "requires": ["B"], "corequires": ["C"]},
            {"course_code": "B", "requires": ["C"]},
            {"course_code": "C", "corequires": ["A"]},
        ],
    )
    expected = {
        ("A", "B", "requires"),
        ("A", "C", "corequires"),
        ("B", "C", "requires"),
        ("C", "A", "corequires"),
    }
    for _ in range(2):
        assert import_catalog(db_session, tmp_path).prerequisite_edges_imported == 4
        assert _stored_edges(db_session) == expected


def test_write_failure_rolls_back_catalog_replacement(db_session: Session, tmp_path: Path):
    from sqlalchemy.exc import IntegrityError

    import_catalog(db_session, get_settings().fixtures_dir)
    before = _stored_edges(db_session)
    before_courses = set(db_session.scalars(select(CourseModel.code)))
    _write_fixture(tmp_path, courses=[{"code": "A", "title": "A", "credits": 3}] * 2, sections=[])
    with pytest.raises(IntegrityError):
        import_catalog(db_session, tmp_path)
    assert _stored_edges(db_session) == before
    assert set(db_session.scalars(select(CourseModel.code))) == before_courses
