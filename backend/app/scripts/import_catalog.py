"""Import the fixture catalog into the database.

The read path (``app/repositories/fixtures.py``, ``CatalogService``) parses
``fixtures/synthetic/*.json`` straight into in-memory domain objects and never touches the
database — that stays as-is. This script is for the write-side stories that need the same data
sitting in the SQL tables (``CourseModel``, ``SectionModel``, ``TimeSlotModel``,
``PrerequisiteEdgeModel``).

    python -m app.scripts.import_catalog
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Tuple

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models.catalog import (
    CourseModel,
    PrerequisiteEdgeModel,
    SectionModel,
    TimeSlotModel,
)
from app.repositories.fixtures import _load, _load_prerequisites, _parse_time


@dataclass
class ImportReport:
    """What the import actually did, for Scenario 1's count check and Scenario 2's report."""

    courses_imported: int = 0
    sections_imported: int = 0
    #: (section id, reason) for every section skipped instead of stored.
    sections_skipped: List[Tuple[str, str]] = field(default_factory=list)
    time_slots_imported: int = 0
    prerequisite_edges_imported: int = 0


def import_catalog(session: Session, directory: Path) -> ImportReport:
    """Load the fixture at ``directory`` into the catalog tables, inside one transaction.

    Idempotent: the catalog tables are cleared first, so running this twice never hits a unique
    constraint or duplicates a row. A section with no time slots is invalid — it is skipped and
    recorded in the report rather than raising and aborting the rest of the import.
    Invalid requirement graphs raise ValueError before replacement; write failures roll back
    the replacement savepoint.
    """

    # Validate the full graph before any destructive SQL, including on SQLite without FKs.
    courses = _load(directory, "courses")
    sections = _load(directory, "sections")
    prerequisites = _load_prerequisites(directory, (row["code"] for row in courses))
    report = ImportReport()

    with session.begin_nested():
        # Children before parents: SQLite's in-memory engine (used by tests) does not enforce
        # ON DELETE CASCADE unless foreign keys are explicitly turned on for the connection.
        session.execute(delete(TimeSlotModel))
        session.execute(delete(PrerequisiteEdgeModel))
        session.execute(delete(SectionModel))
        session.execute(delete(CourseModel))

        for row in courses:
            session.add(
                CourseModel(
                    code=row["code"],
                    title=row["title"],
                    credits=int(row["credits"]),
                    kind=row.get("kind", "elective"),
                    department=row.get("department"),
                )
            )
            report.courses_imported += 1

        for row in sections:
            slots = row.get("slots") or []
            if not slots:
                report.sections_skipped.append((row["id"], "no time slots"))
                continue

            session.add(
                SectionModel(
                    id=row["id"],
                    course_code=row["course_code"],
                    kind=row["kind"],
                    number=row["number"],
                    instructor=row.get("instructor"),
                    capacity=int(row.get("capacity", 0)),
                    enrolled=int(row.get("enrolled", 0)),
                )
            )
            report.sections_imported += 1

            for slot in slots:
                session.add(
                    TimeSlotModel(
                        section_id=row["id"],
                        weekday=slot["weekday"],
                        start=_parse_time(slot["start"]),
                        end=_parse_time(slot["end"]),
                        room=slot.get("room"),
                    )
                )
                report.time_slots_imported += 1

        for rule in prerequisites.values():
            course_code = rule.course_code
            for required_code in rule.requires:
                session.add(
                    PrerequisiteEdgeModel(
                        course_code=course_code,
                        required_code=required_code,
                        kind="requires",
                    )
                )
                report.prerequisite_edges_imported += 1
            for required_code in rule.corequires:
                session.add(
                    PrerequisiteEdgeModel(
                        course_code=course_code,
                        required_code=required_code,
                        kind="corequires",
                    )
                )
                report.prerequisite_edges_imported += 1

    session.commit()
    return report


def main() -> None:
    directory = get_settings().fixtures_dir
    session = SessionLocal()
    try:
        report = import_catalog(session, directory)
    finally:
        session.close()

    print(
        f"imported {report.courses_imported} courses, {report.sections_imported} sections "
        f"({report.time_slots_imported} time slots), "
        f"{report.prerequisite_edges_imported} prerequisite edges"
    )
    if report.sections_skipped:
        print(f"skipped {len(report.sections_skipped)} section(s):")
        for section_id, reason in report.sections_skipped:
            print(f"  - {section_id}: {reason}")


if __name__ == "__main__":
    main()
