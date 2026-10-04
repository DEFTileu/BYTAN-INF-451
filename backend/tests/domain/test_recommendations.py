"""Recommendation scoring. Rank and explanation must come from the same structure."""

from __future__ import annotations

from dataclasses import replace

from app.domain.eligibility import ReasonCode
from app.domain.models import (
    Catalog,
    CompletedCourse,
    Course,
    CourseKind,
    PrerequisiteRule,
    SectionKind,
    Student,
)
from app.domain.recommendations import SIGNAL_WEIGHTS, recommend_courses, score_course
from tests.conftest import section


def test_study_plan_outranks_everything_else(simple_student, simple_catalog):
    planned = score_course("B200", simple_student, simple_catalog)

    assert planned.score >= SIGNAL_WEIGHTS["in_study_plan"]
    assert any(s.signal == "in_study_plan" for s in planned.signals)


def test_every_recommendation_explains_itself(student, catalog):
    items = recommend_courses(student, catalog, limit=5)

    assert items
    for item in items:
        assert item.reasons, f"{item.course_code} ranked with no reason"
        # The reasons come from the signals that produced the score — not a second path.
        assert len(item.reasons) <= len(item.signals)


def test_reasons_are_ordered_by_contribution(student, catalog):
    top = recommend_courses(student, catalog, limit=1)[0]
    contributions = [s.contribution for s in sorted(top.signals, key=lambda s: -s.contribution)]

    assert contributions == sorted(contributions, reverse=True)


def test_retake_ranks_above_a_plain_planned_course(student, catalog):
    """INF271 is failed and in the plan; INF372 is only in the plan."""

    items = {r.course_code: r.score for r in recommend_courses(student, catalog, limit=10)}

    assert items["INF271"] > items["INF372"]


def test_ineligible_courses_are_excluded_by_default(student, catalog):
    codes = {r.course_code for r in recommend_courses(student, catalog, limit=20)}

    # INF451 requires INF351, which the student has not passed.
    assert "INF451" not in codes


def test_ineligible_courses_can_be_requested_for_forward_planning(student, catalog):
    codes = {
        r.course_code
        for r in recommend_courses(student, catalog, include_ineligible=True, limit=20)
    }

    assert "INF451" in codes


def test_a_course_that_does_not_fit_the_budget_loses_that_signal(simple_student, simple_catalog):
    generous = score_course("B200", simple_student, simple_catalog, remaining_credits=10)
    tight = score_course("B200", simple_student, simple_catalog, remaining_credits=2)

    assert generous.score > tight.score
    assert not any(s.signal == "fits_credit_budget" for s in tight.signals)


def test_with_no_credit_limit_every_course_fits_the_budget(simple_student, simple_catalog):
    unlimited = replace(simple_student, credit_limit=None)

    for code in ("B200", "C300"):
        scored = score_course(code, unlimited, simple_catalog)
        assert any(s.signal == "fits_credit_budget" for s in scored.signals)
        assert not scored.eligibility or not any(
            r.code is ReasonCode.CREDIT_LIMIT_EXCEEDED for r in scored.eligibility.reasons
        )


def test_unlocking_power_rewards_a_bottleneck_course():
    catalog = Catalog(
        courses={
            "ROOT": Course(code="ROOT", title="Root", credits=5),
            "LEAF": Course(code="LEAF", title="Leaf", credits=5),
            "X1": Course(code="X1", title="X1", credits=5),
            "X2": Course(code="X2", title="X2", credits=5),
        },
        prerequisites={
            "X1": PrerequisiteRule(course_code="X1", requires=("ROOT",)),
            "X2": PrerequisiteRule(course_code="X2", requires=("ROOT",)),
        },
    )
    student = Student(id="s", program="p", year=1, credit_limit=30)

    assert (
        score_course("ROOT", student, catalog).score > score_course("LEAF", student, catalog).score
    )


def test_interest_matches_the_department(simple_catalog):
    student = Student(id="s", program="p", year=1, credit_limit=30, interests=("Robotics",))
    catalog = Catalog(
        courses={
            "R100": Course(
                code="R100",
                title="Robots",
                credits=5,
                kind=CourseKind.ELECTIVE,
                department="Robotics",
            )
        }
    )

    result = score_course("R100", student, catalog)

    assert any(s.signal == "matches_interest" for s in result.signals)


def test_empty_candidate_set_returns_nothing_rather_than_failing(simple_student, simple_catalog):
    assert recommend_courses(simple_student, simple_catalog, candidates=[]) == ()


def test_unknown_course_scores_zero_without_raising(simple_student, simple_catalog):
    result = score_course("ZZ999", simple_student, simple_catalog)

    assert result.score == 0.0
    assert not result.eligible


def test_ranking_is_deterministic(student, catalog):
    first = [r.course_code for r in recommend_courses(student, catalog, limit=10)]
    second = [r.course_code for r in recommend_courses(student, catalog, limit=10)]

    assert first == second


def test_completed_course_is_never_recommended(catalog):
    student = Student(
        id="s",
        program="Information Systems",
        year=4,
        credit_limit=21,
        completed=(CompletedCourse(code="INF151", passed=True),),
    )

    codes = {r.course_code for r in recommend_courses(student, catalog, limit=20)}

    assert "INF151" not in codes


def test_default_ranking_excludes_courses_without_sections(simple_student, simple_catalog):
    assert recommend_courses(simple_student, simple_catalog) == ()


def test_explicit_candidates_can_be_ranked_for_forward_planning(simple_student, simple_catalog):
    assert [
        r.course_code
        for r in recommend_courses(simple_student, simple_catalog, candidates=["B200", "B200"])
    ] == ["B200"]


def test_default_ranking_keeps_jointly_takeable_corequisites():
    courses = {code: Course(code, code, 5) for code in ("A1", "B2")}
    sections = [section(code + "-1N", code, SectionKind.LECTURE) for code in courses]
    catalog = Catalog(
        courses=courses,
        sections={s.id: s for s in sections},
        prerequisites={"A1": PrerequisiteRule("A1", corequires=("B2",))},
    )
    student = Student("s", None, 1, 20)

    items = recommend_courses(student, catalog)

    assert {r.course_code for r in items} == {"A1", "B2"}
    assert all(r.eligible for r in items)


def test_unknown_credit_budget_has_no_fit_signal(simple_student, simple_catalog):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)

    item = score_course("B200", student, simple_catalog)

    assert not any(s.signal == "fits_credit_budget" for s in item.signals)
    assert not item.eligible
    assert item.eligibility is not None and not item.eligibility.complete


def test_default_ranking_respects_remaining_budget_after_pool_filter(student, catalog):
    assert recommend_courses(student, catalog, remaining_credits=0) == ()


def test_remaining_budget_rejects_a_course_with_a_budget_blocked_corequisite():
    courses = {
        "A1": Course("A1", "A1", 5),
        "B2": Course("B2", "B2", 10),
    }
    sections = [section(code + "-1N", code, SectionKind.LECTURE) for code in courses]
    catalog = Catalog(
        courses=courses,
        sections={s.id: s for s in sections},
        prerequisites={"A1": PrerequisiteRule("A1", corequires=("B2",))},
    )
    student = Student("s", None, 1, 20)

    assert recommend_courses(student, catalog, remaining_credits=5) == ()
    items = recommend_courses(student, catalog, remaining_credits=5, include_ineligible=True)
    first = next(item for item in items if item.course_code == "A1")
    assert not first.eligible
    assert first.eligibility.missing_prerequisites == ("B2",)
    assert [
        item.course_code for item in recommend_courses(student, catalog, remaining_credits=10)
    ] == ["B2"]


def test_known_unlimited_student_respects_an_explicit_remaining_budget(simple_catalog):
    student = Student("s", None, 1, None)

    item = score_course("B200", student, simple_catalog, remaining_credits=0)

    assert not item.eligible
    assert ReasonCode.CREDIT_LIMIT_EXCEEDED in {r.code for r in item.eligibility.reasons}
    assert (
        recommend_courses(student, simple_catalog, candidates=["B200"], remaining_credits=0) == ()
    )


def test_remaining_budget_cannot_loosen_an_academic_limit(simple_catalog):
    student = Student("s", None, 1, 5)

    item = score_course("B200", student, simple_catalog, remaining_credits=30)

    assert not item.eligible
    assert not any(s.signal == "fits_credit_budget" for s in item.signals)
    reason = next(r for r in item.eligibility.reasons if r.code == ReasonCode.CREDIT_LIMIT_EXCEEDED)
    assert reason.details["credit_limit"] == 5


def test_explicit_remaining_budget_preserves_unknown_academic_policy(
    simple_student, simple_catalog
):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)

    item = score_course("B200", student, simple_catalog, remaining_credits=10)

    assert not item.eligible
    assert not item.eligibility.complete
    assert ReasonCode.DATA_UNAVAILABLE in {r.code for r in item.eligibility.reasons}
