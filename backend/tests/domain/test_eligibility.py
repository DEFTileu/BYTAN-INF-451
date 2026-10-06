"""Eligibility rules. Every verdict must carry the reason that produced it."""

from __future__ import annotations

from dataclasses import replace

from app.domain.eligibility import (
    ReasonCode,
    check_eligibility,
    check_selection,
    detect_prerequisite_cycles,
    unlocked_by,
    unlocking_power,
)
from app.domain.models import Catalog, CompletedCourse, Course, PrerequisiteRule, Student


def test_eligible_when_prerequisites_are_passed(simple_student, simple_catalog):
    result = check_eligibility("B200", simple_student, simple_catalog)

    assert result.eligible
    assert ReasonCode.PREREQUISITES_SATISFIED in {r.code for r in result.reasons}


def test_locked_course_names_the_missing_prerequisite(simple_student, simple_catalog):
    result = check_eligibility("C300", simple_student, simple_catalog)

    assert not result.eligible
    assert result.missing_prerequisites == ("B200",)
    assert any(r.code is ReasonCode.MISSING_PREREQUISITE and r.blocking for r in result.reasons)
    # "Locked" alone is what the portal already does; the message must name the course.
    assert "B200" in result.blocking_reasons[0].message


def test_unknown_course_is_blocked_not_assumed_available(simple_student, simple_catalog):
    result = check_eligibility("ZZ999", simple_student, simple_catalog)

    assert not result.eligible
    assert result.reasons[0].code is ReasonCode.UNKNOWN_COURSE


def test_already_passed_course_is_blocked(simple_student, simple_catalog):
    result = check_eligibility("A100", simple_student, simple_catalog)

    assert not result.eligible
    assert any(r.code is ReasonCode.ALREADY_PASSED for r in result.reasons)


def test_credit_limit_is_checked_across_the_whole_selection(simple_student, simple_catalog):
    # limit 15; B200 is 6 credits, so 10 already selected leaves only 5.
    result = check_eligibility("B200", simple_student, simple_catalog, selected_credits=10)

    assert not result.eligible
    reason = next(r for r in result.reasons if r.code is ReasonCode.CREDIT_LIMIT_EXCEEDED)
    assert reason.details["credit_limit"] == 15


def test_a_student_with_no_credit_limit_is_never_over_it(simple_student, simple_catalog):
    unlimited = replace(simple_student, credit_limit=None)

    result = check_eligibility("B200", unlimited, simple_catalog, selected_credits=10_000)

    assert result.eligible
    assert ReasonCode.CREDIT_LIMIT_EXCEEDED not in {r.code for r in result.reasons}
    assert not any("limit" in r.message for r in result.reasons)


def test_credit_limit_hit_exactly_is_allowed(simple_student, simple_catalog):
    """The boundary: 9 + 6 == 15 is fine; 10 + 6 is not. Off-by-one lives here."""

    result = check_eligibility("B200", simple_student, simple_catalog, selected_credits=9)

    assert result.eligible


def test_selection_blocks_the_course_that_crosses_the_limit():
    """Credits accumulate in order, so the course that crosses the limit is the one blocked —
    which is what a student expects when they add a fifth course."""

    catalog = Catalog(
        courses={
            "E100": Course(code="E100", title="E100", credits=6),
            "E200": Course(code="E200", title="E200", credits=6),
        }
    )
    student = Student(id="s", program="p", year=1, credit_limit=10)

    results = check_selection(["E100", "E200"], student, catalog)

    assert results[0].eligible
    assert not results[1].eligible
    assert ReasonCode.CREDIT_LIMIT_EXCEEDED in {r.code for r in results[1].reasons}


def test_corequisite_satisfied_by_another_course_in_the_same_cart():
    catalog = Catalog(
        courses={
            "X100": Course(code="X100", title="X", credits=5),
            "Y100": Course(code="Y100", title="Y", credits=5),
        },
        prerequisites={"X100": PrerequisiteRule(course_code="X100", corequires=("Y100",))},
    )
    student = Student(id="s", program="p", year=1, credit_limit=30)

    alone = check_eligibility("X100", student, catalog)
    together = check_eligibility("X100", student, catalog, selected_codes=["X100", "Y100"])

    assert not alone.eligible
    assert together.eligible


def test_unlocked_by_reports_forward_planning(simple_student, simple_catalog):
    # Passing C300 leaves D400 needing only B200, which the student has not passed either.
    assert unlocked_by("C300", simple_student, simple_catalog) == ()

    with_b200 = Student(
        id="s",
        program="p",
        year=3,
        credit_limit=15,
        completed=(
            CompletedCourse(code="A100", passed=True),
            CompletedCourse(code="B200", passed=True),
        ),
    )
    assert unlocked_by("C300", with_b200, simple_catalog) == ("D400",)


def test_unlocking_power_counts_direct_dependents(simple_catalog):
    assert unlocking_power("B200", simple_catalog) == 2  # C300 and D400
    assert unlocking_power("D400", simple_catalog) == 0


def test_prerequisite_cycle_is_detected_rather_than_looping_forever():
    catalog = Catalog(
        courses={
            "P": Course(code="P", title="P", credits=5),
            "Q": Course(code="Q", title="Q", credits=5),
        },
        prerequisites={
            "P": PrerequisiteRule(course_code="P", requires=("Q",)),
            "Q": PrerequisiteRule(course_code="Q", requires=("P",)),
        },
    )

    assert detect_prerequisite_cycles(catalog)


def test_the_real_fixture_has_no_prerequisite_cycle(catalog):
    assert detect_prerequisite_cycles(catalog) == ()


def test_fixture_student_cannot_take_the_capstone_yet(student, catalog):
    result = check_eligibility("INF451", student, catalog)

    assert not result.eligible
    assert result.missing_prerequisites == ("INF351",)


def test_failed_course_is_flagged_as_a_retake(student, catalog):
    result = check_eligibility("INF271", student, catalog)

    assert result.eligible
    assert ReasonCode.RETAKE_AVAILABLE in {r.code for r in result.reasons}


def test_unknown_academic_inputs_do_not_confirm_eligibility(simple_student, simple_catalog):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)
    catalog = replace(simple_catalog, prerequisites_known=False)

    result = check_eligibility("B200", student, catalog)

    assert not result.eligible
    assert not result.complete
    reason = next(r for r in result.reasons if r.code == ReasonCode.DATA_UNAVAILABLE)
    assert reason.details["missing_fields"] == ["prerequisites", "credit_limit"]


def test_known_blocker_stays_certain_with_unknown_other_inputs(simple_student, simple_catalog):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)
    catalog = replace(simple_catalog, prerequisites_known=False)

    result = check_eligibility("A100", student, catalog)

    assert not result.eligible
    assert result.complete
    assert ReasonCode.DATA_UNAVAILABLE not in {r.code for r in result.reasons}


def test_unknown_course_stays_certain_with_unknown_academic_inputs(simple_student, simple_catalog):
    result = check_eligibility(
        "UNKNOWN",
        replace(simple_student, credit_limit_known=False),
        replace(simple_catalog, prerequisites_known=False),
    )

    assert result.complete
    assert not result.eligible


def test_in_progress_and_later_passed_attempts_are_not_retakes():
    student = Student(
        id="s",
        program=None,
        year=1,
        credit_limit=20,
        completed=(
            CompletedCourse("A1", grade="IP", passed=False),
            CompletedCourse("B2", grade="F", passed=False),
            CompletedCourse("B2", grade="B", passed=True),
            CompletedCourse("C3", grade="F", passed=False),
        ),
    )

    assert student.failed_codes == frozenset({"C3"})


def test_selection_does_not_use_a_budget_blocked_corequisite():
    catalog = Catalog(
        courses={code: Course(code, code, 5) for code in ("A1", "B2")},
        prerequisites={"A1": PrerequisiteRule("A1", corequires=("B2",))},
    )
    student = Student("s", None, 1, 5)

    results = check_selection(["A1", "B2"], student, catalog)

    assert not any(result.eligible for result in results)
    assert results[0].missing_prerequisites == ("B2",)
    assert ReasonCode.CREDIT_LIMIT_EXCEEDED in {r.code for r in results[1].reasons}


def test_selection_does_not_use_a_prerequisite_blocked_corequisite():
    catalog = Catalog(
        courses={code: Course(code, code, 5) for code in ("A1", "B2", "C3")},
        prerequisites={
            "A1": PrerequisiteRule("A1", corequires=("B2",)),
            "B2": PrerequisiteRule("B2", requires=("C3",)),
        },
    )
    student = Student("s", None, 1, 20)

    results = check_selection(["A1", "B2"], student, catalog)

    assert results[0].missing_prerequisites == ("B2",)
    assert results[1].missing_prerequisites == ("C3",)


def test_duplicate_selection_does_not_charge_credits_twice():
    catalog = Catalog(courses={"A1": Course("A1", "A1", 5)})
    results = check_selection(["A1", "A1"], Student("s", None, 1, 5), catalog)

    assert len(results) == 1
    assert results[0].eligible
