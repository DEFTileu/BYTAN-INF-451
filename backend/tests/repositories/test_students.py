"""StudentRepository — the stored student record as a domain object.

The join is the non-trivial part: a ``StudentModel`` row plus its ``completed_courses`` rows have to
come back as one ``app.domain.models.Student`` with nothing from the fixture mixed in.
"""

from __future__ import annotations

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.student import CompletedCourseModel, StudentModel
from app.repositories.students import StudentRepository


@pytest.fixture
def session_factory(test_db_engine):
    return sessionmaker(bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True)


def test_an_unknown_handle_is_none_not_an_error(session_factory):
    """The caller decides what "no stored record" means; see app.services.profile."""

    with session_factory() as session:
        assert StudentRepository(session).get("student-does-not-exist") is None


def test_a_stored_student_comes_back_with_its_own_transcript(session_factory):
    with session_factory() as session:
        session.add(StudentModel(id="repo-student-1", program="Computer Science", year=2))
        session.add_all(
            [
                CompletedCourseModel(
                    student_id="repo-student-1", course_code="INF271", grade="F", passed=False
                ),
                CompletedCourseModel(
                    student_id="repo-student-1", course_code="INF151", grade="A", passed=True
                ),
            ]
        )
        session.commit()

        student = StudentRepository(session).get("repo-student-1")

        assert (student.id, student.program, student.year) == (
            "repo-student-1",
            "Computer Science",
            2,
        )
        # Ordered by code, so the output is stable regardless of insert order.
        assert [c.code for c in student.completed] == ["INF151", "INF271"]
        assert student.passed_codes == frozenset({"INF151"})
        assert student.failed_codes == frozenset({"INF271"})


def test_a_student_with_no_imported_transcript_has_an_empty_one(session_factory):
    """Not the fixture student's grades — app.repositories.students says why."""

    with session_factory() as session:
        session.add(StudentModel(id="repo-student-2", program="Information Systems", year=1))
        session.commit()

        student = StudentRepository(session).get("repo-student-2")

        assert student.completed == ()
        assert student.passed_codes == frozenset()


def test_the_unstored_fields_are_empty_not_invented(session_factory):
    """``StudentModel`` has no study_plan/interests column — a known, documented gap."""

    with session_factory() as session:
        session.add(StudentModel(id="repo-student-3", program="Computer Science", year=3))
        session.commit()

        student = StudentRepository(session).get("repo-student-3")

        assert student.study_plan == ()
        assert student.interests == ()


def test_create_adds_a_row_with_the_policy_credit_limit(session_factory):
    with session_factory() as session:
        repository = StudentRepository(session)

        repository.create("repo-student-4", program="Computer Science", year=2)
        session.commit()

        assert repository.get("repo-student-4").credit_limit == 21
