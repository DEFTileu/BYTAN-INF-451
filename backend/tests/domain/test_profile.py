"""Academic progress: pure, needs nothing but the function.

Boundaries covered: a failed attempt, a retake (failed then passed), a code the catalog does not
carry, a zero-credit course versus an unknown one, and an empty transcript.
"""

from __future__ import annotations

from app.domain.eligibility import ReasonCode, check_eligibility
from app.domain.models import Catalog, CompletedCourse, Course, CourseKind, Student
from app.domain.profile import summarize_progress


def _catalog(*courses: Course) -> Catalog:
    return Catalog(courses={c.code: c for c in courses})


def _student(*completed: CompletedCourse, credit_limit: int = 21) -> Student:
    return Student(
        id="student-test",
        program="Information Systems",
        year=3,
        credit_limit=credit_limit,
        completed=completed,
    )


def test_earned_credits_sums_only_passed_courses() -> None:
    catalog = _catalog(
        Course(code="A100", title="Intro", credits=5, kind=CourseKind.MANDATORY),
        Course(code="B200", title="Middle", credits=6),
    )
    student = _student(
        CompletedCourse(code="A100", grade="A", passed=True),
        CompletedCourse(code="B200", grade="F", passed=False),
    )

    progress = summarize_progress(student, catalog)

    assert progress.earned_credits == 5
    assert progress.passed_count == 1
    assert progress.failed_count == 1


def test_a_failed_attempt_stays_on_the_record() -> None:
    """``app.domain.eligibility`` offers a retake off ``failed_codes`` — the row must survive."""

    catalog = _catalog(Course(code="A100", title="Intro", credits=5))
    progress = summarize_progress(
        _student(CompletedCourse(code="A100", grade="F", passed=False)), catalog
    )

    assert [item.code for item in progress.completed] == ["A100"]
    assert progress.completed[0].earned_credits == 0
    assert progress.earned_credits == 0


def test_a_retake_earns_its_credits_once() -> None:
    catalog = _catalog(Course(code="A100", title="Intro", credits=5))
    student = _student(
        CompletedCourse(code="A100", grade="F", passed=False),
        CompletedCourse(code="A100", grade="B", passed=True),
    )

    progress = summarize_progress(student, catalog)

    assert progress.earned_credits == 5
    # Both attempts are still listed: the profile shows the history, the total does not double it.
    assert len(progress.completed) == 2


def test_the_passing_attempt_is_listed_first_whatever_the_row_order() -> None:
    catalog = _catalog(Course(code="A100", title="Intro", credits=5))
    passed_first = _student(
        CompletedCourse(code="A100", grade="B", passed=True),
        CompletedCourse(code="A100", grade="F", passed=False),
    )
    failed_first = _student(
        CompletedCourse(code="A100", grade="F", passed=False),
        CompletedCourse(code="A100", grade="B", passed=True),
    )

    assert summarize_progress(passed_first, catalog).completed[0].passed is True
    assert summarize_progress(failed_first, catalog).completed[0].passed is True


def test_an_unknown_course_code_is_reported_and_earns_nothing() -> None:
    """QA Scenario 2's read-side half: the code is surfaced, not silently dropped."""

    catalog = _catalog(Course(code="A100", title="Intro", credits=5))
    student = _student(
        CompletedCourse(code="A100", grade="A", passed=True),
        CompletedCourse(code="ZZZ999", grade="A", passed=True),
    )

    progress = summarize_progress(student, catalog)

    assert progress.unknown_codes == ("ZZZ999",)
    assert progress.earned_credits == 5

    unknown = next(item for item in progress.completed if item.code == "ZZZ999")
    assert unknown.in_catalog is False
    assert unknown.credits is None
    assert unknown.title is None
    # The attempt is kept: the student did take it, we just cannot price it.
    assert unknown.passed is True


def test_a_zero_credit_course_is_not_an_unknown_course() -> None:
    """``credits=0`` is a known weight; ``credits=None`` is no answer. They must not collapse."""

    catalog = _catalog(Course(code="A100", title="Seminar", credits=0))
    progress = summarize_progress(_student(CompletedCourse(code="A100", passed=True)), catalog)

    assert progress.unknown_codes == ()
    assert progress.completed[0].in_catalog is True
    assert progress.completed[0].credits == 0
    assert progress.earned_credits == 0


def test_attempts_are_sorted_by_code() -> None:
    catalog = _catalog(
        Course(code="C300", title="Advanced", credits=6),
        Course(code="A100", title="Intro", credits=5),
        Course(code="B200", title="Middle", credits=6),
    )
    student = _student(
        CompletedCourse(code="C300", passed=True),
        CompletedCourse(code="A100", passed=True),
        CompletedCourse(code="B200", passed=True),
    )

    progress = summarize_progress(student, catalog)

    assert [item.code for item in progress.completed] == ["A100", "B200", "C300"]


def test_an_empty_transcript_is_a_valid_profile() -> None:
    progress = summarize_progress(_student(), _catalog())

    assert progress.earned_credits == 0
    assert progress.completed == ()
    assert progress.unknown_codes == ()
    assert progress.program == "Information Systems"
    assert progress.credit_limit == 21


def test_the_profile_carries_the_credit_budget_the_limit_rule_spends() -> None:
    catalog = _catalog(Course(code="A100", title="Intro", credits=5))
    progress = summarize_progress(
        _student(CompletedCourse(code="A100", passed=True), credit_limit=15), catalog
    )

    assert progress.credit_limit == 15


# --- the completed courses must be queryable by course code -------------------


def test_a_completed_course_is_queryable_by_code(student) -> None:
    attempt = student.attempt("INF151")

    assert attempt is not None
    assert attempt.grade == "A"
    assert attempt.passed is True


def test_querying_a_course_never_attempted_returns_none(student) -> None:
    assert student.attempt("ZZZ999") is None


def test_querying_a_retaken_course_returns_the_passing_attempt() -> None:
    student = _student(
        CompletedCourse(code="A100", grade="F", passed=False),
        CompletedCourse(code="A100", grade="B", passed=True),
    )

    attempt = student.attempt("A100")

    assert attempt is not None
    assert attempt.passed is True
    assert attempt.grade == "B"


def test_querying_a_failed_course_returns_the_failed_attempt() -> None:
    student = _student(CompletedCourse(code="A100", grade="F", passed=False))

    attempt = student.attempt("A100")

    assert attempt is not None
    assert attempt.passed is False
    assert attempt.grade == "F"


# --- the same transcript feeds the eligibility checker ------------------------


def test_the_profile_and_the_eligibility_checker_agree_on_what_was_passed(student, catalog) -> None:
    """Story #7's second responsibility: one transcript, read by both. Not two records that drift.

    Asserted against the committed fixture rather than a hand-built one, because agreement on
    invented data would prove only that this test built it consistently.
    """

    progress = summarize_progress(student, catalog)

    passed_in_profile = {item.code for item in progress.completed if item.passed}
    assert passed_in_profile == set(student.passed_codes)

    for code in passed_in_profile:
        verdict = check_eligibility(code, student, catalog)
        assert verdict.eligible is False
        assert ReasonCode.ALREADY_PASSED in {reason.code for reason in verdict.reasons}
