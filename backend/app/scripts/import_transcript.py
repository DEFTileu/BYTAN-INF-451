"""Import student profiles and transcripts from a fixture into the database.

The fixture read path (``app/repositories/fixtures.py``) parses ``fixtures/synthetic/students.json``
straight into domain objects and never touches the database. This script is the write side for the
stored records (``StudentModel``, ``CompletedCourseModel``) that ``app.repositories.students`` reads
and ``app.services.students.StudentResolver`` serves to a signed-in account's own requests.

    python -m app.scripts.import_catalog     # courses first: transcripts are checked against them
    python -m app.scripts.import_transcript

Input is the fixture shape written by ``app/repositories/sdu/export.py``, so an anonymized SDU
export can be imported by pointing ``--directory`` at it. Only anonymized data ever reaches this
script: it stores whatever ``id`` it is given, and deriving that handle is
``app/repositories/sdu/anonymize.py``'s job, not this one.

**Importing for a BYTAN account (``--account``).** A student who saves their programme and year in
account settings gets a student record whose handle is derived from their *account*
(``app.services.account.derive_student_id``), while an SDU export is keyed by a handle derived from
their *SDU reference* (``app.repositories.sdu.anonymize``). The two never match, so a plain import
would store the transcript under a handle no account points at, and the student's profile would
stay empty forever. ``--account`` closes that: it looks the account up, uses its linked handle
(creating and linking the student record through ``AccountSettingsService.save_studies`` when it
has none), and writes the export's transcript under *that* handle. The export's own ``id`` is not
stored at all on this path.

    python -m app.scripts.import_transcript --directory <export dir> --account <sdu email>

The email is a lookup key and nothing more: it is normalized the way login normalizes it, and it is
never written to the student row, a fixture, or stdout/stderr — the output names the handle and the
counts. ``--account`` imports exactly one transcript; narrow a multi-student file with
``--student``.

On that path the import writes the completed courses and the credit limit (portal policy, never
editable in settings). Programme and year are the student's own statement from settings, so a linked
record keeps them; an unlinked account is seeded with the export's values, because a student record
cannot exist without them.

Known, deliberate gap: ``study_plan`` and ``interests`` are present in the fixture and in
``app.domain.models.Student``, but ``StudentModel`` has no column for either — story #7 scopes the
stored record to "program, year, credit limit and completed courses with grades". They are reported
as skipped rather than dropped in silence, so the gap is visible to whoever adds those columns.
"""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.email import normalize_email
from app.core.errors import BytanError, DataUnavailableError, NotFoundError, ValidationError
from app.db.session import SessionLocal
from app.models.account import AccountModel
from app.models.catalog import CourseModel
from app.models.student import CompletedCourseModel, StudentModel
from app.repositories.fixtures import _load
from app.schemas.account import PROGRAM_MAX_LENGTH, PROGRAM_MIN_LENGTH, YEAR_MAX, YEAR_MIN
from app.services.account import AccountSettingsService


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
    #: The handle the transcript was written under, on the ``--account`` path only. Pseudonymous;
    #: reported so the operator can confirm which record was filled without the email appearing.
    account_student_id: Optional[str] = None
    #: Set only when ``--account`` had to create the record: the export's programme and year it
    #: was seeded with, which the CLI reports so the student knows to check them in settings.
    seeded_program: Optional[str] = None
    seeded_year: Optional[int] = None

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


def _store_completed(
    session: Session,
    student_id: str,
    row: Dict[str, Any],
    known_codes: Set[str],
    report: TranscriptImportReport,
) -> None:
    """Add ``row``'s completed courses under ``student_id``. The caller clears old rows first.

    Shared by the plain and the ``--account`` import so the retake rule below exists once.
    """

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

        _store_completed(session, student_id, row, known_codes, report)

    session.commit()
    return report


@dataclass(frozen=True)
class _ParsedTranscript:
    """One export row, fully read and checked before anything is written (``--account`` path)."""

    program: str
    year: int
    credit_limit: int
    row: Dict[str, Any]


def _parse_for_account(row: Dict[str, Any]) -> _ParsedTranscript:
    """Read every field the ``--account`` import will use, or refuse the whole import.

    Parsing up front is half of the "nothing is written on failure" guarantee (the other half is
    the single commit in :func:`import_transcript_for_account`). A missing key or a non-numeric
    value is a :class:`ValidationError` naming the field — never a bare ``KeyError`` traceback —
    and the programme and year are held to the same bounds the settings screen enforces
    (``app.schemas.account``), because on this path they can seed a settings-owned record.
    """

    def fail(detail: str) -> ValidationError:
        return ValidationError(f"the export row is malformed: {detail}; nothing imported")

    try:
        program = str(row["program"]).strip()
        year = int(row["year"])
        credit_limit = int(row["credit_limit"])
    except KeyError as exc:
        raise fail(f"missing field {exc.args[0]!r}") from None
    except (TypeError, ValueError):
        raise fail("year and credit_limit must be whole numbers") from None

    if not PROGRAM_MIN_LENGTH <= len(program) <= PROGRAM_MAX_LENGTH:
        raise fail(f"program must be {PROGRAM_MIN_LENGTH}-{PROGRAM_MAX_LENGTH} characters")
    if not YEAR_MIN <= year <= YEAR_MAX:
        raise fail(f"year must be {YEAR_MIN}-{YEAR_MAX}")
    if credit_limit < 0:
        raise fail("credit_limit must not be negative")

    completed = row.get("completed", [])
    if not isinstance(completed, list):
        raise fail("completed must be a list")
    for index, item in enumerate(completed):
        if not isinstance(item, dict) or not isinstance(item.get("code"), str) or not item["code"]:
            raise fail(f"completed[{index}] has no course code")

    return _ParsedTranscript(program=program, year=year, credit_limit=credit_limit, row=row)


def import_transcript_for_account(
    session: Session,
    directory: Path,
    email: str,
    *,
    student_ids: Optional[Sequence[str]] = None,
) -> TranscriptImportReport:
    """Write one export's transcript under the student record linked to the account for ``email``.

    All or nothing. Every check that can refuse the import runs before anything is staged — the
    account lookup, the one-transcript rule, the row itself (:func:`_parse_for_account`) and the
    catalog check — and then the student record, the account link and the transcript are written
    in **one** transaction. A failure at any point rolls it back, so an account is never left
    linked to a record without its transcript.

    Error messages never contain the email, including a database failure during the lookup (see
    ``main`` and ``app.db.session``'s ``hide_parameters``).
    """

    try:
        account = session.execute(
            select(AccountModel).where(AccountModel.email == normalize_email(email))
        ).scalar_one_or_none()
    except SQLAlchemyError as exc:
        # SQLAlchemy's message embeds the bound parameters — here, the email. Replace it with one
        # that names the failure class only, and drop the chained exception so no traceback
        # printer can surface it either.
        raise DataUnavailableError(
            f"the account lookup failed ({type(exc).__name__}); is the database reachable and "
            "migrated (`alembic upgrade head`)? Nothing imported"
        ) from None
    if account is None:
        raise NotFoundError("no BYTAN account is registered for the given email; nothing imported")

    wanted = set(student_ids) if student_ids is not None else None
    rows = [r for r in _load(directory, "students") if wanted is None or r.get("id") in wanted]
    if len(rows) != 1:
        raise ValidationError(
            f"--account imports exactly one transcript, but the selection holds {len(rows)}; "
            "narrow it with --student"
        )
    parsed = _parse_for_account(rows[0])
    known_codes = _known_course_codes(session)

    report = TranscriptImportReport()
    try:
        if account.student_id is None:
            # The same code the settings screen uses, so the handle and the link are minted one
            # way — but staged, not committed: it lands with the transcript or not at all.
            student = AccountSettingsService(session).stage_studies(
                account, program=parsed.program, year=parsed.year
            )
            report.students_imported = 1
            report.seeded_program = parsed.program
            report.seeded_year = parsed.year
        else:
            student = session.get(StudentModel, account.student_id)
            if student is None:  # accounts.student_id is ON DELETE SET NULL; should be unreachable
                raise NotFoundError("the account's linked student record no longer exists")
            report.students_updated = 1

        student_id = student.id
        session.execute(
            delete(CompletedCourseModel).where(CompletedCourseModel.student_id == student_id)
        )
        student.credit_limit = parsed.credit_limit
        _store_completed(session, student_id, parsed.row, known_codes, report)
        report.account_student_id = student_id
        session.commit()
    except BaseException:
        session.rollback()
        raise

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
    parser.add_argument(
        "--account",
        metavar="EMAIL",
        default=None,
        help="Write the transcript under the student record linked to this BYTAN account "
        "(created and linked if missing). Used only as a lookup key; never stored or printed.",
    )
    args = parser.parse_args(argv)

    directory = args.directory or get_settings().fixtures_dir
    session = SessionLocal()
    try:
        if args.account is not None:
            report = import_transcript_for_account(
                session, directory, args.account, student_ids=args.students
            )
        else:
            report = import_transcripts(session, directory, student_ids=args.students)
    except BytanError as exc:
        # The messages above are written never to contain the email; print only them.
        print(f"error: {exc.message}", file=sys.stderr)
        raise SystemExit(1) from None
    except SQLAlchemyError as exc:
        # Any database failure outside the guarded lookup (the catalog read, the commit). Its
        # text can carry bound parameters, so only the class is printed. The engine also runs
        # with hide_parameters=True (app.db.session); this does not rely on it.
        print(
            f"error: the database operation failed ({type(exc).__name__}); nothing imported",
            file=sys.stderr,
        )
        raise SystemExit(1) from None
    finally:
        session.close()

    if report.account_student_id is not None:
        if report.students_imported:
            print(
                f"created and linked the account's student record {report.account_student_id}, "
                f"seeded from the export with programme {report.seeded_program!r} and year "
                f"{report.seeded_year} (the student can change both in account settings); "
                f"stored {report.completed_imported} completed course(s)"
            )
        else:
            print(
                f"updated the account's student record {report.account_student_id} "
                "(its programme and year were kept as saved in account settings); "
                f"stored {report.completed_imported} completed course(s)"
            )
    else:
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
