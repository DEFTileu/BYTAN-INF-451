"""Import student profiles and transcripts from a fixture into the database.

The read path (``app/repositories/fixtures.py`` -> ``CatalogService`` -> ``ProfileService``) parses
``fixtures/synthetic/students.json`` straight into domain objects and never touches the database.
This script is the write side, for the stories that need the same records in SQL
(``StudentModel``, ``CompletedCourseModel``) — the same split ``import_catalog.py`` establishes.

    python -m app.scripts.import_catalog     # courses first: transcripts are checked against them
    python -m app.scripts.import_transcript

Input is the fixture shape written by ``app/repositories/sdu/export.py``, so an anonymized SDU
export can be imported by pointing ``--directory`` at it. Only anonymized data ever reaches this
script: it stores whatever ``id`` it is given, and deriving that handle is
``app/repositories/sdu/anonymize.py``'s job, not this one.

Known, deliberate gap: ``study_plan`` and ``interests`` are present in the fixture and in
``app.domain.models.Student``, but ``StudentModel`` has no column for either — story #7 scopes the
stored record to "program, year, credit limit and completed courses with grades". They are reported
as skipped rather than dropped in silence, so the gap is visible to whoever adds those columns.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import DataUnavailableError
from app.db.session import SessionLocal
from app.models.catalog import CourseModel
from app.models.student import CompletedCourseModel, StudentModel
from app.repositories.fixtures import _load


@dataclass
class TranscriptImportReport:
    """What the import did. ``unknown_course_codes`` is Scenario 2's report."""

    students_imported: int = 0
    students_updated: int = 0
    completed_imported: int = 0
    #: (student id, course code) for every transcript row skipped because the catalog has no such
    #: course. Recorded instead of raising: the rest of the transcript is still worth keeping.
    unknown_course_codes: List[Tuple[str, str]] = field(default_factory=list)
    #: Fields present in the input that ``StudentModel`` cannot store yet — see the module
    #: docstring. (student id, field name).
    unstored_fields: List[Tuple[str, str]] = field(default_factory=list)

    @property
    def rows_skipped(self) -> int:
        return len(self.unknown_course_codes)


def _passed(item: Dict[str, Any]) -> bool:
    """Whether a transcript row records a pass.

    Defaults to ``True`` for a row with no ``passed`` key, matching ``_build_students`` in
    ``app/repositories/fixtures.py`` — the two read the same files and must not disagree.
    """

    return bool(item.get("passed", True))


def _known_course_codes(session: Session) -> Set[str]:
    codes = set(session.scalars(select(CourseModel.code)).all())
    if not codes:
        # Without this, an empty catalog table would make every transcript row "unknown" and the
        # import would report a total failure as if the data were bad.
        raise DataUnavailableError(
            "the courses table is empty, so no transcript row can be checked against the catalog; "
            "run `python -m app.scripts.import_catalog` first"
        )
    return codes


def import_transcripts(
    session: Session,
    directory: Path,
    *,
    student_ids: Optional[Sequence[str]] = None,
) -> TranscriptImportReport:
    """Load the students at ``directory`` into the student tables, inside one transaction.

    Idempotent, and deliberately not a wipe-and-reload like ``import_catalog``: a student's row is
    updated in place and only their own completed courses are replaced. ``registration_cart_items``
    references ``students.id``, and re-importing a transcript is no reason to throw away a cart the
    student is in the middle of assembling.

    The transcript is treated as the authoritative record of what the student has attempted, so the
    previous completed rows are replaced rather than merged — a grade corrected upstream must not
    leave the old one behind.

    ``student_ids`` limits the import to those handles; omitted, every student in the file is
    imported.
    """

    report = TranscriptImportReport()
    known_codes = _known_course_codes(session)
    wanted = set(student_ids) if student_ids is not None else None

    for row in _load(directory, "students"):
        student_id = row["id"]
        if wanted is not None and student_id not in wanted:
            continue

        student = session.get(StudentModel, student_id)
        if student is None:
            student = StudentModel(id=student_id)
            session.add(student)
            report.students_imported += 1
        else:
            session.execute(
                delete(CompletedCourseModel).where(CompletedCourseModel.student_id == student_id)
            )
            report.students_updated += 1

        student.program = row["program"]
        student.year = int(row["year"])
        student.credit_limit = int(row["credit_limit"])

        for name in ("study_plan", "interests"):
            if row.get(name):
                report.unstored_fields.append((student_id, name))

        # A retake shows up as two rows for one code, and (student_id, course_code) is unique, so
        # one attempt has to win. A pass beats a fail — the same rule the domain already states in
        # `Student.attempt` and `summarize_progress`, and for the same reason: the student has
        # passed the course. Relying on row order instead would store a passed course as failed
        # whenever the export happens to list the retake first, and eligibility would then offer a
        # retake of a course already passed. Between two attempts of the same outcome the later row
        # wins, as a corrected grade supersedes the one it replaces.
        by_code: Dict[str, Dict[str, Any]] = {}
        for item in row.get("completed", []):
            code = item["code"]
            if code not in known_codes:
                report.unknown_course_codes.append((student_id, code))
                continue
            kept = by_code.get(code)
            if kept is not None and _passed(kept) and not _passed(item):
                continue
            by_code[code] = item

        for code, item in by_code.items():
            session.add(
                CompletedCourseModel(
                    student_id=student_id,
                    course_code=code,
                    grade=item.get("grade"),
                    passed=_passed(item),
                )
            )
            report.completed_imported += 1

    session.commit()
    return report


def main(argv: Optional[Sequence[str]] = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__ or "")
    parser.add_argument(
        "--directory",
        type=Path,
        default=None,
        help="Directory holding students.json. Defaults to the configured fixtures directory.",
    )
    parser.add_argument(
        "--student",
        dest="students",
        action="append",
        default=None,
        help="Import only this student handle. Repeatable.",
    )
    args = parser.parse_args(argv)

    directory = args.directory or get_settings().fixtures_dir
    session = SessionLocal()
    try:
        report = import_transcripts(session, directory, student_ids=args.students)
    finally:
        session.close()

    print(
        f"imported {report.students_imported} student(s), updated {report.students_updated}, "
        f"stored {report.completed_imported} completed course(s)"
    )
    if report.unknown_course_codes:
        print(f"skipped {report.rows_skipped} row(s) whose course is not in the catalog:")
        for student_id, code in report.unknown_course_codes:
            print(f"  - {student_id}: {code} is not in the catalog")
    if report.unstored_fields:
        print("present in the input but not stored (no column yet, see the module docstring):")
        for student_id, name in report.unstored_fields:
            print(f"  - {student_id}: {name}")


if __name__ == "__main__":
    main()
