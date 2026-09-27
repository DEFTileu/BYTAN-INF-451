"""Transcript import: QA Scenario 2 (an unknown course code is reported, the rest is kept).

Every fixture here is invented. A real transcript never reaches a test — see
``backend/tests/repositories/sdu/`` for the same rule on the SDU adapter's side.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Iterator, List

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401 - registers every table on Base.metadata
from app.core.errors import DataUnavailableError
from app.db.base import Base
from app.models.catalog import CourseModel
from app.models.student import CompletedCourseModel, RegistrationCartItemModel, StudentModel
from app.scripts.import_transcript import import_transcripts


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


@pytest.fixture
def catalog_rows(db_session: Session) -> None:
    """A two-course catalog: a transcript row is only stored if its code is in here."""

    db_session.add_all(
        [
            CourseModel(code="AAA101", title="Foundations", credits=5, kind="mandatory"),
            CourseModel(code="BBB202", title="Follow-up", credits=6, kind="elective"),
        ]
    )
    db_session.commit()


def _write_students(directory: Path, students: List[Dict[str, Any]]) -> Path:
    (directory / "students.json").write_text(json.dumps(students), encoding="utf-8")
    return directory


def _student_row(**overrides: Any) -> Dict[str, Any]:
    row: Dict[str, Any] = {
        "id": "student-aaaa1111",
        "program": "Information Systems",
        "year": 3,
        "credit_limit": 21,
        "completed": [
            {"code": "AAA101", "grade": "A", "passed": True},
            {"code": "BBB202", "grade": "F", "passed": False},
        ],
    }
    row.update(overrides)
    return row


# --- Scenario 1: the transcript loads -----------------------------------------


def test_import_stores_the_profile_and_every_attempt(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    directory = _write_students(tmp_path, [_student_row()])

    report = import_transcripts(db_session, directory)

    assert report.students_imported == 1
    assert report.completed_imported == 2
    assert report.unknown_course_codes == []

    student = db_session.get(StudentModel, "student-aaaa1111")
    assert student is not None
    assert student.program == "Information Systems"
    assert student.year == 3
    assert student.credit_limit == 21

    rows = db_session.execute(select(CompletedCourseModel)).scalars().all()
    assert {(r.course_code, r.grade, r.passed) for r in rows} == {
        ("AAA101", "A", True),
        ("BBB202", "F", False),
    }


def test_import_is_idempotent(db_session: Session, tmp_path: Path, catalog_rows: None) -> None:
    directory = _write_students(tmp_path, [_student_row()])

    import_transcripts(db_session, directory)
    second = import_transcripts(db_session, directory)

    assert second.students_imported == 0
    assert second.students_updated == 1
    assert len(db_session.execute(select(StudentModel)).scalars().all()) == 1
    assert len(db_session.execute(select(CompletedCourseModel)).scalars().all()) == 2


def test_reimport_replaces_a_corrected_grade(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    """The transcript is authoritative: an upstream correction must not leave the old grade behind."""

    _write_students(tmp_path, [_student_row()])
    import_transcripts(db_session, tmp_path)

    _write_students(
        tmp_path,
        [_student_row(completed=[{"code": "BBB202", "grade": "B", "passed": True}])],
    )
    import_transcripts(db_session, tmp_path)

    rows = db_session.execute(select(CompletedCourseModel)).scalars().all()
    assert {(r.course_code, r.grade, r.passed) for r in rows} == {("BBB202", "B", True)}


def test_reimport_keeps_the_registration_cart(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    """Re-importing a transcript is no reason to throw away a cart mid-registration."""

    from app.models.catalog import SectionModel

    _write_students(tmp_path, [_student_row()])
    import_transcripts(db_session, tmp_path)

    db_session.add(SectionModel(id="AAA101-N01", course_code="AAA101", kind="N", number="01"))
    db_session.add(
        RegistrationCartItemModel(student_id="student-aaaa1111", section_id="AAA101-N01")
    )
    db_session.commit()

    import_transcripts(db_session, tmp_path)

    cart = db_session.execute(select(RegistrationCartItemModel)).scalars().all()
    assert [item.section_id for item in cart] == ["AAA101-N01"]


@pytest.mark.parametrize(
    "order",
    [
        pytest.param(["fail", "pass"], id="failed-then-passed"),
        pytest.param(["pass", "fail"], id="passed-then-failed"),
    ],
)
def test_a_retake_keeps_the_passing_attempt_whatever_the_row_order(
    db_session: Session, tmp_path: Path, catalog_rows: None, order: List[str]
) -> None:
    """``(student_id, course_code)`` is unique, so one attempt wins — and it is the passing one.

    Both orders are checked deliberately: asserting only the order in which the passing row happens
    to come last would pass for the wrong reason, proving "the last row won" rather than "the pass
    won". The domain says the same thing in ``Student.attempt``; a write path that disagreed would
    store a passed course as failed and hand eligibility a retake of a course already passed.
    """

    attempts = {
        "fail": {"code": "AAA101", "grade": "F", "passed": False},
        "pass": {"code": "AAA101", "grade": "B", "passed": True},
    }
    directory = _write_students(
        tmp_path, [_student_row(completed=[attempts[key] for key in order])]
    )

    report = import_transcripts(db_session, directory)

    assert report.completed_imported == 1
    rows = db_session.execute(select(CompletedCourseModel)).scalars().all()
    assert [(r.grade, r.passed) for r in rows] == [("B", True)]


def test_a_corrected_grade_supersedes_the_row_it_replaces(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    """Between two attempts of the same outcome there is no pass to prefer, so the later row wins."""

    directory = _write_students(
        tmp_path,
        [
            _student_row(
                completed=[
                    {"code": "AAA101", "grade": "B", "passed": True},
                    {"code": "AAA101", "grade": "A", "passed": True},
                ]
            )
        ],
    )

    import_transcripts(db_session, directory)

    rows = db_session.execute(select(CompletedCourseModel)).scalars().all()
    assert [(r.grade, r.passed) for r in rows] == [("A", True)]


def test_only_the_requested_students_are_imported(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    directory = _write_students(
        tmp_path,
        [_student_row(), _student_row(id="student-bbbb2222", completed=[])],
    )

    import_transcripts(db_session, directory, student_ids=["student-bbbb2222"])

    stored = db_session.execute(select(StudentModel)).scalars().all()
    assert [s.id for s in stored] == ["student-bbbb2222"]


# --- Scenario 2: an unknown course code ---------------------------------------


def test_an_unknown_course_code_is_reported_and_the_rest_is_kept(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    directory = _write_students(
        tmp_path,
        [
            _student_row(
                completed=[
                    {"code": "AAA101", "grade": "A", "passed": True},
                    {"code": "ZZZ999", "grade": "A", "passed": True},
                    {"code": "BBB202", "grade": "B", "passed": True},
                ]
            )
        ],
    )

    report = import_transcripts(db_session, directory)

    assert report.unknown_course_codes == [("student-aaaa1111", "ZZZ999")]
    assert report.rows_skipped == 1

    # "Keeps the rest": both known attempts, and the profile itself, are stored.
    assert report.completed_imported == 2
    stored = {r.course_code for r in db_session.execute(select(CompletedCourseModel)).scalars()}
    assert stored == {"AAA101", "BBB202"}
    assert db_session.get(StudentModel, "student-aaaa1111") is not None


def test_a_transcript_of_only_unknown_codes_still_stores_the_profile(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    directory = _write_students(
        tmp_path,
        [_student_row(completed=[{"code": "ZZZ999", "grade": "A", "passed": True}])],
    )

    report = import_transcripts(db_session, directory)

    assert report.students_imported == 1
    assert report.completed_imported == 0
    assert len(report.unknown_course_codes) == 1


def test_an_empty_catalog_is_an_error_not_a_transcript_full_of_unknowns(
    db_session: Session, tmp_path: Path
) -> None:
    """Without the guard, forgetting ``import_catalog`` would look like corrupt transcript data."""

    directory = _write_students(tmp_path, [_student_row()])

    with pytest.raises(DataUnavailableError) as excinfo:
        import_transcripts(db_session, directory)

    assert "import_catalog" in str(excinfo.value)
    assert db_session.execute(select(StudentModel)).scalars().all() == []


# --- the documented gap -------------------------------------------------------


def test_fields_with_no_column_are_reported_rather_than_dropped_silently(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    """``study_plan``/``interests`` are out of story #7's stored scope — but not out of sight."""

    directory = _write_students(
        tmp_path,
        [_student_row(study_plan=["BBB202"], interests=["Computer Science"])],
    )

    report = import_transcripts(db_session, directory)

    assert sorted(name for _, name in report.unstored_fields) == ["interests", "study_plan"]


# --- --account: importing for a BYTAN account (BYTAN-54) -----------------------------------
#
# An export is keyed by an SDU-derived handle; a settings-created student by an account-derived
# one. --account writes the export's transcript under the account's handle so the two meet.

ACCOUNT_EMAIL = "import.target@sdu.edu.kz"


def _register(db_session: Session, email: str = ACCOUNT_EMAIL):
    from app.services.auth import AccountService

    return AccountService(db_session).register(email, "correct-horse")


def _counts(db_session: Session):
    return (
        db_session.query(StudentModel).count(),
        db_session.query(CompletedCourseModel).count(),
    )


def test_account_import_fills_the_linked_students_transcript(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    from app.scripts.import_transcript import import_transcript_for_account
    from app.services.account import AccountSettingsService

    account = _register(db_session)
    linked = AccountSettingsService(db_session).save_studies(account, program="Mathematics", year=1)
    _write_students(tmp_path, [_student_row(id="student-sdu-derived", credit_limit=24)])

    report = import_transcript_for_account(db_session, tmp_path, ACCOUNT_EMAIL)

    assert report.account_student_id == linked.id
    assert report.students_updated == 1
    rows = db_session.scalars(
        select(CompletedCourseModel).where(CompletedCourseModel.student_id == linked.id)
    ).all()
    assert {r.course_code for r in rows} == {"AAA101", "BBB202"}
    student = db_session.get(StudentModel, linked.id)
    # The student's own statement from settings is kept; portal policy is taken from the export.
    assert (student.program, student.year, student.credit_limit) == ("Mathematics", 1, 24)
    # The export's own handle is not stored on this path.
    assert db_session.get(StudentModel, "student-sdu-derived") is None


def test_account_import_replaces_the_previous_transcript(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    from app.scripts.import_transcript import import_transcript_for_account

    _register(db_session)
    _write_students(tmp_path, [_student_row()])
    import_transcript_for_account(db_session, tmp_path, ACCOUNT_EMAIL)
    _write_students(
        tmp_path, [_student_row(completed=[{"code": "AAA101", "grade": "B", "passed": True}])]
    )

    report = import_transcript_for_account(db_session, tmp_path, ACCOUNT_EMAIL)

    rows = db_session.scalars(
        select(CompletedCourseModel).where(
            CompletedCourseModel.student_id == report.account_student_id
        )
    ).all()
    assert [(r.course_code, r.grade) for r in rows] == [("AAA101", "B")]


def test_account_import_creates_and_links_a_record_for_an_unlinked_account(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    from app.scripts.import_transcript import import_transcript_for_account
    from app.services.account import derive_student_id

    account = _register(db_session)
    assert account.student_id is None
    _write_students(tmp_path, [_student_row(program="Information Systems", year=3)])

    report = import_transcript_for_account(db_session, tmp_path, "  Import.Target@SDU.edu.kz ")

    db_session.refresh(account)
    assert account.student_id == derive_student_id(account.id) == report.account_student_id
    assert report.students_imported == 1
    student = db_session.get(StudentModel, account.student_id)
    assert (student.program, student.year) == ("Information Systems", 3)
    assert report.completed_imported == 2


def test_an_unknown_email_fails_clearly_and_writes_nothing(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    from app.scripts.import_transcript import import_transcript_for_account

    _write_students(tmp_path, [_student_row()])
    before = _counts(db_session)

    with pytest.raises(Exception) as caught:
        import_transcript_for_account(db_session, tmp_path, "nobody.here@sdu.edu.kz")

    assert caught.value.code == "not_found"
    assert "nobody.here" not in caught.value.message
    assert _counts(db_session) == before


def test_account_import_refuses_an_ambiguous_file(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    from app.scripts.import_transcript import import_transcript_for_account

    account = _register(db_session)
    _write_students(tmp_path, [_student_row(id="student-a"), _student_row(id="student-b")])

    with pytest.raises(Exception) as caught:
        import_transcript_for_account(db_session, tmp_path, ACCOUNT_EMAIL)

    assert caught.value.code == "validation_error"
    assert account.student_id is None, "nothing linked when the import was refused"

    # --student narrows it to one, and then it goes through.
    report = import_transcript_for_account(
        db_session, tmp_path, ACCOUNT_EMAIL, student_ids=["student-b"]
    )
    assert report.completed_imported == 2


def test_the_email_appears_in_no_output(
    engine: Engine, db_session: Session, tmp_path: Path, catalog_rows: None, capsys, monkeypatch
) -> None:
    """Success and failure alike: stdout and stderr name a handle and counts, never the address."""

    import app.scripts.import_transcript as module

    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)
    monkeypatch.setattr(module, "SessionLocal", factory)
    _register(db_session)
    _write_students(tmp_path, [_student_row()])

    module.main(["--directory", str(tmp_path), "--account", ACCOUNT_EMAIL])
    success = capsys.readouterr()

    with pytest.raises(SystemExit) as exited:
        module.main(["--directory", str(tmp_path), "--account", "missing.person@sdu.edu.kz"])
    failure = capsys.readouterr()

    assert exited.value.code == 1
    assert "stored 2 completed course(s)" in success.out
    assert "error:" in failure.err
    for stream in (success.out, success.err, failure.out, failure.err):
        assert "import.target" not in stream.lower()
        assert "missing.person" not in stream.lower()
        assert "@" not in stream


def test_without_account_the_plain_import_is_unchanged(
    db_session: Session, tmp_path: Path, catalog_rows: None
) -> None:
    """The option is additive: no --account, the export's own handle is stored as before."""

    _register(db_session)
    _write_students(tmp_path, [_student_row(id="student-plain")])

    report = import_transcripts(db_session, tmp_path)

    assert report.account_student_id is None
    assert db_session.get(StudentModel, "student-plain") is not None


# --- --account is all-or-nothing, and never prints the email (pre-PR review) --------------


@pytest.mark.parametrize(
    ("label", "overrides"),
    [
        ("missing-credit-limit", {"credit_limit": None}),
        ("non-numeric-year", {"year": "third"}),
        ("year-out-of-range", {"year": 2026}),
        ("course-without-a-code", {"completed": [{"grade": "A", "passed": True}]}),
        ("completed-not-a-list", {"completed": "AAA101"}),
    ],
)
def test_a_malformed_row_writes_nothing_and_links_nothing(
    db_session: Session, tmp_path: Path, catalog_rows: None, label, overrides
) -> None:
    from app.scripts.import_transcript import import_transcript_for_account

    account = _register(db_session, f"malformed.{label}@sdu.edu.kz")
    row = _student_row(**{k: v for k, v in overrides.items() if v is not None})
    for key, value in overrides.items():
        if value is None:
            del row[key]
    _write_students(tmp_path, [row])
    before = _counts(db_session)

    with pytest.raises(Exception) as caught:
        import_transcript_for_account(db_session, tmp_path, f"malformed.{label}@sdu.edu.kz")

    assert caught.value.code == "validation_error", "a named refusal, not a KeyError traceback"
    assert "nothing imported" in caught.value.message
    db_session.refresh(account)
    assert account.student_id is None
    assert _counts(db_session) == before


def test_a_failure_after_staging_rolls_the_link_back(
    db_session: Session, tmp_path: Path, catalog_rows: None, monkeypatch
) -> None:
    """The single transaction, tested apart from parsing: whatever fails once the record and the
    link are staged, neither survives."""

    import app.scripts.import_transcript as module

    account = _register(db_session, "staged.failure@sdu.edu.kz")
    _write_students(tmp_path, [_student_row()])
    before = _counts(db_session)

    def explode(*args, **kwargs):
        raise RuntimeError("simulated failure while writing the transcript")

    monkeypatch.setattr(module, "_store_completed", explode)

    with pytest.raises(RuntimeError):
        module.import_transcript_for_account(db_session, tmp_path, "staged.failure@sdu.edu.kz")

    db_session.refresh(account)
    assert account.student_id is None
    assert _counts(db_session) == before


def test_a_failing_account_lookup_prints_no_email(tmp_path: Path, capsys, monkeypatch) -> None:
    """An unmigrated database: SQLAlchemy's own message would carry ``[parameters: ('<email>',)]``.

    The engine here deliberately does *not* set hide_parameters, so this proves the CLI's own
    guard, not the production engine's setting.
    """

    import app.scripts.import_transcript as module

    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql("ALTER TABLE accounts DROP COLUMN first_name")
    monkeypatch.setattr(
        module, "SessionLocal", sessionmaker(bind=engine, expire_on_commit=False, future=True)
    )
    _write_students(tmp_path, [_student_row()])

    with pytest.raises(SystemExit) as exited:
        module.main(["--directory", str(tmp_path), "--account", "secret.person@sdu.edu.kz"])
    out = capsys.readouterr()

    assert exited.value.code == 1
    assert "account lookup failed" in out.err
    assert "alembic upgrade head" in out.err
    for stream in (out.out, out.err):
        assert "secret.person" not in stream.lower()
        assert "@" not in stream
        assert "parameters" not in stream


def test_the_production_engine_hides_bound_parameters():
    """Defence in depth for every query that binds an email or a hash, not only this CLI."""

    from app.db.session import engine

    assert engine.hide_parameters is True


def test_seeding_an_unlinked_account_is_reported(
    engine: Engine, db_session: Session, tmp_path: Path, catalog_rows: None, capsys, monkeypatch
) -> None:
    import app.scripts.import_transcript as module

    monkeypatch.setattr(
        module,
        "SessionLocal",
        sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True),
    )
    _register(db_session, "seeded.report@sdu.edu.kz")
    _write_students(tmp_path, [_student_row(program="Information Systems", year=3)])

    module.main(["--directory", str(tmp_path), "--account", "seeded.report@sdu.edu.kz"])
    first = capsys.readouterr().out
    module.main(["--directory", str(tmp_path), "--account", "seeded.report@sdu.edu.kz"])
    second = capsys.readouterr().out

    assert "seeded from the export with programme 'Information Systems' and year 3" in first
    assert "account settings" in first
    assert "kept as saved in account settings" in second
    assert "seeded" not in second
    assert "@" not in first + second
