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


def test_course_larger_than_credit_limit_is_still_eligible(simple_student, simple_catalog):
    result = check_eligibility("B200", replace(simple_student, credit_limit=0), simple_catalog)

    assert result.eligible and result.complete
    assert not any("credit" in reason.code.value for reason in result.reasons)


def test_unknown_credit_limit_does_not_prevent_eligibility(simple_student, simple_catalog):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)

    result = check_eligibility("B200", student, simple_catalog)

    assert result.eligible and result.complete
    assert ReasonCode.DATA_UNAVAILABLE not in {reason.code for reason in result.reasons}


def test_known_credit_limit_does_not_change_other_eligibility_rules(simple_student, simple_catalog):
    student = replace(simple_student, credit_limit=0)

    result = check_eligibility("C300", student, simple_catalog)

    assert not result.eligible
    assert result.missing_prerequisites == ("B200",)


def test_large_selection_is_not_blocked_by_credit_totals():
    catalog = Catalog(courses={code: Course(code, code, 6) for code in ("E100", "E200", "E300")})
    student = Student(id="s", program="p", year=1, credit_limit=0)

    for codes in (["E100", "E200", "E300"], ["E300", "E200", "E100"]):
        results = check_selection(codes, student, catalog)
        assert len(results) == 3
        assert all(result.eligible and result.complete for result in results)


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
    assert reason.details["missing_fields"] == ["prerequisites"]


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


def test_selection_keeps_corequisites_despite_low_credit_limit():
    catalog = Catalog(
        courses={code: Course(code, code, 5) for code in ("A1", "B2")},
        prerequisites={"A1": PrerequisiteRule("A1", corequires=("B2",))},
    )
    student = Student("s", None, 1, 0)

    results = check_selection(["A1", "B2"], student, catalog)

    assert all(result.eligible and result.complete for result in results)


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


def test_duplicate_selection_is_checked_once():
    catalog = Catalog(courses={"A1": Course("A1", "A1", 5)})
    results = check_selection(["A1", "A1"], Student("s", None, 1, 5), catalog)

    assert len(results) == 1
    assert results[0].eligible


def test_credit_summary_counts_locked_and_already_passed_courses(simple_student, simple_catalog):
    from app.domain.eligibility import summarize_selection_credits

    summary = summarize_selection_credits(["A100", "B200", "C300"], simple_student, simple_catalog)

    assert summary.selected_credits == 17
    assert summary.credit_limit == 15
    assert summary.limit_exceeded
    assert summary.exceeded_by == 2
    assert summary.complete
    reason = summary.reasons[0]
    assert reason.code is ReasonCode.CREDIT_LIMIT_EXCEEDED
    assert "17" in reason.message and "15" in reason.message and "2" in reason.message
    assert reason.details["exceeded_by"] == 2
    # The summary warning does not alter the existing ordered eligibility assessment.
    assert check_selection(["A100", "B200", "C300"], simple_student, simple_catalog)[1].eligible


def test_credit_summary_counts_unique_courses_independently_of_order(
    simple_student, simple_catalog
):
    from app.domain.eligibility import summarize_selection_credits

    first = summarize_selection_credits(
        ["C300", "B200", "A100", "B200"], simple_student, simple_catalog
    )
    reordered = summarize_selection_credits(
        ["A100", "B200", "C300"], simple_student, simple_catalog
    )

    assert first == reordered
    assert first.selected_credits == 17


def test_credit_summary_allows_exact_limit_and_clears_warning_after_removal():
    from app.domain.eligibility import summarize_selection_credits

    catalog = Catalog(
        courses={code: Course(code=code, title=code, credits=5) for code in ("A", "B", "C")}
    )
    student = Student(id="s", program="p", year=1, credit_limit=10)
    over = summarize_selection_credits(["A", "B", "C"], student, catalog)
    at_limit = summarize_selection_credits(["A", "B"], student, catalog)
    below = summarize_selection_credits(["A"], student, catalog)
    empty = summarize_selection_credits([], student, catalog)

    assert over.limit_exceeded and over.exceeded_by == 5
    for result, total in ((at_limit, 10), (below, 5), (empty, 0)):
        assert result.selected_credits == total
        assert result.complete
        assert not result.limit_exceeded
        assert result.exceeded_by == 0
        assert not result.reasons


def test_credit_summary_reports_unknown_courses_without_claiming_complete_total(
    simple_student, simple_catalog
):
    from app.domain.eligibility import summarize_selection_credits

    result = summarize_selection_credits(
        ["B200", "UNKNOWN", "UNKNOWN", "OTHER"], simple_student, simple_catalog
    )

    assert result.selected_credits == 6
    assert not result.complete
    assert not result.limit_exceeded
    assert result.unknown_course_codes == ("UNKNOWN", "OTHER")
    assert result.reasons[0].code is ReasonCode.UNKNOWN_COURSE
    assert result.reasons[0].courses == result.unknown_course_codes


def test_incomplete_selection_still_warns_when_known_credits_exceed_limit(
    simple_student, simple_catalog
):
    from app.domain.eligibility import summarize_selection_credits

    result = summarize_selection_credits(
        ["A100", "B200", "C300", "UNKNOWN"], simple_student, simple_catalog
    )

    assert result.limit_exceeded
    assert not result.complete
    assert {reason.code for reason in result.reasons} == {
        ReasonCode.CREDIT_LIMIT_EXCEEDED,
        ReasonCode.UNKNOWN_COURSE,
    }


def test_credit_summary_reports_an_unknown_limit_instead_of_inventing_one(simple_catalog):
    from app.domain.eligibility import summarize_selection_credits

    student = Student(id="s", program=None, year=1, credit_limit=None, credit_limit_known=False)

    summary = summarize_selection_credits(["A100", "B200"], student, simple_catalog)

    assert summary.selected_credits > 0
    assert summary.credit_limit is None
    assert not summary.limit_known
    assert not summary.limit_exceeded
    assert summary.exceeded_by == 0
    assert [r.code for r in summary.reasons] == [ReasonCode.DATA_UNAVAILABLE]
