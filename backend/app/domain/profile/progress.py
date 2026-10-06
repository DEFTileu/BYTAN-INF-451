"""Academic progress: what a student has earned so far. Pure functions.

Joins a student's transcript against the catalog, because a ``CompletedCourse`` carries only a code
and a grade — the credit value of that code lives in the catalog. Credits therefore cannot be
summed anywhere but here, where both halves are in hand.

Like every other verdict in ``app.domain``, the result carries its own evidence: a code the catalog
does not know is reported rather than dropped, so the credit total is always explainable.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Tuple

from app.domain.models import Catalog, Student


@dataclass(frozen=True)
class CompletedCourseProgress:
    """One attempted course, resolved against the catalog.

    ``title`` and ``credits`` are ``None`` exactly when the catalog does not carry ``code`` — see
    :attr:`in_catalog`. They are not defaulted to ``""``/``0``: a missing credit value and a
    zero-credit course are different facts, and the UI has to be able to tell them apart.
    """

    code: str
    grade: Optional[str]
    passed: bool
    title: Optional[str] = None
    credits: Optional[int] = None

    @property
    def in_catalog(self) -> bool:
        return self.credits is not None

    @property
    def earned_credits(self) -> int:
        """Credits this attempt actually contributes: a pass, with a known credit value."""

        if not self.passed or self.credits is None:
            return 0
        return self.credits


@dataclass(frozen=True)
class StudentProgress:
    """The profile summary: the student's own record plus the totals derived from it."""

    student_id: str
    program: Optional[str]
    year: int
    credit_limit: Optional[int]
    earned_credits: int
    credit_limit_known: bool = True
    completed: Tuple[CompletedCourseProgress, ...] = ()
    #: Attempted codes the catalog does not carry. Excluded from ``earned_credits`` — BYTAN has no
    #: credit value for them and does not guess one — and surfaced so the total can be explained.
    unknown_codes: Tuple[str, ...] = ()

    @property
    def passed_count(self) -> int:
        return sum(1 for item in self.completed if item.passed)

    @property
    def failed_count(self) -> int:
        return sum(1 for item in self.completed if not item.passed)


def summarize_progress(student: Student, catalog: Catalog) -> StudentProgress:
    """Resolve ``student``'s transcript against ``catalog`` and total the credits earned.

    Only a passed attempt earns credits: a failed one stays in ``completed`` because
    :meth:`app.domain.models.Student.failed_codes` — and therefore the retake hint in
    ``app.domain.eligibility`` — needs the attempt on record.

    A repeated code (a retake, which the SDU transcript does report as two rows) is counted once,
    and the passing attempt wins: re-passing a course does not earn its credits twice. Attempts are
    returned sorted by code so the output is stable regardless of transcript row order.
    """

    resolved = []
    unknown = []
    for item in student.completed:
        course = catalog.course(item.code)
        if course is None:
            unknown.append(item.code)
        resolved.append(
            CompletedCourseProgress(
                code=item.code,
                grade=item.grade,
                passed=item.passed,
                title=course.title if course else None,
                credits=course.credits if course else None,
            )
        )

    resolved.sort(key=lambda item: (item.code, not item.passed))

    # One entry per code decides the credit total: the first after the sort above, which is the
    # passing attempt when the student both failed and later passed the same course.
    counted = {}
    for item in resolved:
        counted.setdefault(item.code, item)

    return StudentProgress(
        student_id=student.id,
        program=student.program,
        year=student.year,
        credit_limit=student.credit_limit,
        earned_credits=sum(item.earned_credits for item in counted.values()),
        credit_limit_known=student.credit_limit_known,
        completed=tuple(resolved),
        unknown_codes=tuple(sorted(set(unknown))),
    )
