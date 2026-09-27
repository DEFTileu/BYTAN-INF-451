"""Persistence for the student record — the SQL side of ``app.domain.models.Student``.

There are two sources of a ``Student``: ``app.repositories.fixtures`` (the synthetic demo students,
no database) and this repository (the ``students`` and ``completed_courses`` tables). Which one a
request reads is decided in one place, ``app.services.students.StudentResolver``, for the profile,
eligibility and recommendations alike.

**Where a linked student's completed courses come from, stated once, here.** They come from
``completed_courses`` and from nowhere else. The one writer of that table is
``app.scripts.import_transcript``; for a settings-created student it has to be run with
``--account <email>``, which writes the SDU export's transcript under the account's handle (the
export's own handle is derived from the SDU reference and never matches it). Until that import has
run, a ``Student`` this repository returns has an empty transcript — the honest answer for an
account that has only saved its programme and year. The alternative, falling
back to the fixture student's grades for a real account, would put someone else's transcript behind
a real student's name and let the profile screen report earned credits that nobody earned. The
fixture fallback in ``app.services.students`` is all-or-nothing for exactly this reason: a request
is answered either entirely from the fixture demo student or entirely from the linked student, never
a DB row wearing fixture grades.

``StudentModel`` has no column for ``study_plan`` or ``interests`` (see
``app.scripts.import_transcript``'s module docstring for that known gap), so the ``Student`` built
here leaves both empty rather than guessing. Eligibility and the profile do not read them;
recommendation scoring does, and will see a student with no declared plan — a weaker ranking, not a
wrong one.
"""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.models import CompletedCourse, Student
from app.models.student import CompletedCourseModel, StudentModel


class StudentRepository:
    """Reads and writes the stored student record. One aggregate, one repository."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_model(self, student_id: str) -> Optional[StudentModel]:
        """The ORM row, for a caller that is about to modify it. Readers want :meth:`get`."""

        return self._session.get(StudentModel, student_id)

    def get(self, student_id: str) -> Optional[Student]:
        """The stored student as a domain object, or ``None`` when there is no such row."""

        model = self._session.get(StudentModel, student_id)
        if model is None:
            return None

        rows = self._session.scalars(
            select(CompletedCourseModel)
            .where(CompletedCourseModel.student_id == student_id)
            .order_by(CompletedCourseModel.course_code)
        ).all()

        return Student(
            id=model.id,
            program=model.program,
            year=model.year,
            credit_limit=model.credit_limit,
            completed=tuple(
                CompletedCourse(code=row.course_code, grade=row.grade, passed=row.passed)
                for row in rows
            ),
            study_plan=(),
            interests=(),
        )

    def create(self, student_id: str, *, program: str, year: int) -> StudentModel:
        """Add a student row. ``credit_limit`` keeps the column default — it is academic policy.

        Added to the session but not committed: the transaction belongs to the service, which has
        to write ``accounts.student_id`` in the same one.
        """

        model = StudentModel(id=student_id, program=program, year=year)
        self._session.add(model)
        return model
