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


def test_student_credit_limit_does_not_change_scores_or_reasons(simple_student, simple_catalog):
    """The stored limit is not a budget: only an explicit remaining_credits feeds the signal."""

    generous = score_course("B200", replace(simple_student, credit_limit=30), simple_catalog)
    zero = score_course("B200", replace(simple_student, credit_limit=0), simple_catalog)

    assert generous == zero
    assert zero.eligible
    assert not any(s.signal == "fits_credit_budget" for s in zero.signals)
    assert not any("credit" in reason.lower() for reason in zero.reasons)


def test_unknown_credit_limit_has_no_effect_on_ranking(student, catalog):
    unknown = replace(student, credit_limit=None, credit_limit_known=False)

    assert recommend_courses(unknown, catalog) == recommend_courses(student, catalog)


def test_credit_budget_signal_is_silent_without_a_budget(student, catalog):
    for item in recommend_courses(student, catalog, limit=20):
        assert not any(s.signal == "fits_credit_budget" for s in item.signals)
    assert recommend_courses(student, catalog) == recommend_courses(
        student, catalog, remaining_credits=None
    )


def test_course_that_fits_the_budget_gets_the_signal_and_a_reason(simple_student, simple_catalog):
    item = score_course("B200", simple_student, simple_catalog, remaining_credits=6)

    signal = next(s for s in item.signals if s.signal == "fits_credit_budget")
    assert signal.weight == SIGNAL_WEIGHTS["fits_credit_budget"]
    assert signal.reason == "Its 6 credits fit your remaining 6."
    assert signal.reason in item.reasons


def test_course_over_the_budget_gets_no_signal_but_stays_eligible(simple_student, simple_catalog):
    item = score_course("B200", simple_student, simple_catalog, remaining_credits=5)

    assert not any(s.signal == "fits_credit_budget" for s in item.signals)
    assert item.eligible


def test_credit_budget_reorders_but_never_excludes():
    courses = {
        "BIG": Course("BIG", "Big", 10),
        "MID": Course("MID", "Mid", 6),
        "SML": Course("SML", "Small", 3),
    }
    catalog = Catalog(courses=courses, sections={})
    student = Student("s", None, 1, 30)
    codes = list(courses)

    without = recommend_courses(student, catalog, candidates=codes)
    with_budget = recommend_courses(student, catalog, candidates=codes, remaining_credits=6)

    assert [r.course_code for r in without] == ["BIG", "MID", "SML"]
    assert [r.course_code for r in with_budget] == ["MID", "SML", "BIG"]
    assert {r.course_code for r in with_budget} == set(codes)


def test_zero_remaining_credits_keeps_every_course(student, catalog):
    unbudgeted = recommend_courses(student, catalog, limit=50)
    budgeted = recommend_courses(student, catalog, limit=50, remaining_credits=0)

    assert {r.course_code for r in budgeted} == {r.course_code for r in unbudgeted}
    assert not any(s.signal == "fits_credit_budget" for r in budgeted for s in r.signals)


def test_study_plan_course_outranks_a_non_plan_course_with_a_higher_score():
    """Six dependents = 12.0 from unlocking alone; the plan course only has the 10.0 plan signal."""

    courses = {
        code: Course(code, code, 5) for code in ("HUB", "PLAN", *[f"D{i}" for i in range(6)])
    }
    catalog = Catalog(
        courses=courses,
        sections={},
        prerequisites={
            f"D{i}": PrerequisiteRule(course_code=f"D{i}", requires=("HUB",)) for i in range(6)
        },
    )
    student = Student("s", None, 1, 30, study_plan=("PLAN",))

    hub = score_course("HUB", student, catalog)
    plan = score_course("PLAN", student, catalog)
    ranked = recommend_courses(student, catalog, candidates=["HUB", "PLAN"])

    assert hub.score == 12.0 and plan.score == 10.0
    assert [r.course_code for r in ranked] == ["PLAN", "HUB"]
    assert ranked[0].score < ranked[1].score  # the order is the rule, the score stays honest


def test_study_plan_course_outranks_a_non_plan_course_even_with_the_credit_signal():
    courses = {
        "HUB": Course("HUB", "Hub", 3, kind=CourseKind.MANDATORY),
        "PLAN": Course("PLAN", "Plan", 30),
        **{f"D{i}": Course(f"D{i}", f"D{i}", 5) for i in range(6)},
    }
    catalog = Catalog(
        courses=courses,
        sections={},
        prerequisites={
            f"D{i}": PrerequisiteRule(course_code=f"D{i}", requires=("HUB",)) for i in range(6)
        },
    )
    student = Student("s", None, 1, 30, study_plan=("PLAN",), interests=())

    ranked = recommend_courses(student, catalog, candidates=["HUB", "PLAN"], remaining_credits=3)

    assert [r.course_code for r in ranked] == ["PLAN", "HUB"]
    assert ranked[1].score > ranked[0].score


def test_non_plan_courses_keep_score_order():
    courses = {
        "LOW": Course("LOW", "Low", 5),
        "HIGH": Course("HIGH", "High", 5, kind=CourseKind.MANDATORY),
    }
    catalog = Catalog(courses=courses, sections={})
    student = Student("s", None, 1, 30)

    ranked = recommend_courses(student, catalog, candidates=["LOW", "HIGH"])

    assert [r.course_code for r in ranked] == ["HIGH", "LOW"]


def test_equal_scores_are_ordered_by_course_code():
    courses = {code: Course(code, code, 5) for code in ("C1", "A1", "B1")}
    catalog = Catalog(courses=courses, sections={})
    student = Student("s", None, 1, 30)

    ranked = recommend_courses(student, catalog, candidates=["C1", "A1", "B1"])

    assert [r.course_code for r in ranked] == ["A1", "B1", "C1"]
    assert len({r.score for r in ranked}) == 1


def test_limit_keeps_the_best_courses_after_plan_ordering():
    courses = {code: Course(code, code, 5) for code in ("A1", "B1", "C1")}
    catalog = Catalog(courses=courses, sections={})
    student = Student("s", None, 1, 30, study_plan=("C1",))

    ranked = recommend_courses(student, catalog, candidates=["A1", "B1", "C1"], limit=2)

    assert [r.course_code for r in ranked] == ["C1", "A1"]


def test_empty_pool_when_everything_is_passed():
    courses = {code: Course(code, code, 5) for code in ("A1", "B1")}
    sections = [section(code + "-1N", code, SectionKind.LECTURE) for code in courses]
    catalog = Catalog(courses=courses, sections={s.id: s for s in sections})
    student = Student(
        "s",
        None,
        1,
        30,
        completed=tuple(CompletedCourse(code=code, grade="A", passed=True) for code in courses),
    )

    assert recommend_courses(student, catalog, remaining_credits=30) == ()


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


def test_unknown_credit_limit_does_not_make_scored_course_incomplete(
    simple_student, simple_catalog
):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)

    item = score_course("B200", student, simple_catalog)

    assert item.eligible
    assert item.eligibility is not None and item.eligibility.complete
    assert not any(s.signal == "fits_credit_budget" for s in item.signals)


def test_zero_credit_limit_does_not_empty_recommendations(student, catalog):
    assert recommend_courses(replace(student, credit_limit=0), catalog) == recommend_courses(
        student, catalog
    )


def test_recommendations_keep_eligible_corequisites_with_low_credit_limit():
    courses = {"A1": Course("A1", "A1", 5), "B2": Course("B2", "B2", 10)}
    sections = [section(code + "-1N", code, SectionKind.LECTURE) for code in courses]
    catalog = Catalog(
        courses=courses,
        sections={s.id: s for s in sections},
        prerequisites={"A1": PrerequisiteRule("A1", corequires=("B2",))},
    )
    student = Student("s", None, 1, 0)

    items = recommend_courses(student, catalog)

    assert [item.course_code for item in items] == ["A1", "B2"]
    assert all(item.eligible for item in items)


def test_explicit_candidates_are_not_filtered_by_credit_limit(simple_student, simple_catalog):
    student = replace(simple_student, credit_limit=0)

    assert [
        item.course_code for item in recommend_courses(student, simple_catalog, candidates=["B200"])
    ] == ["B200"]


def test_low_credit_limit_does_not_hide_a_missing_prerequisite(simple_student, simple_catalog):
    item = score_course("C300", replace(simple_student, credit_limit=0), simple_catalog)

    assert not item.eligible
    assert item.eligibility.missing_prerequisites == ("B200",)


def test_missing_prerequisite_rules_still_prevent_confirmed_eligibility(
    simple_student, simple_catalog
):
    student = replace(simple_student, credit_limit=None, credit_limit_known=False)
    catalog = replace(simple_catalog, prerequisites_known=False)

    item = score_course("B200", student, catalog)

    assert not item.eligible
    assert not item.eligibility.complete
    assert ReasonCode.DATA_UNAVAILABLE in {r.code for r in item.eligibility.reasons}


def _unlock_catalog() -> Catalog:
    return Catalog(
        courses={
            code: Course(code=code, title=f"T{code}", credits=5)
            for code in ("A100", "B200", "C300", "D400")
        },
        prerequisites={
            "C300": PrerequisiteRule(course_code="C300", requires=("A100", "B200")),
        },
    )


def _unlock_reason(student: Student, code: str) -> str:
    rec = score_course(code, student, _unlock_catalog())
    return next(s.reason for s in rec.signals if s.signal == "unlocks_courses")


def test_does_not_claim_unlock_when_other_prerequisites_remain():
    student = Student(id="s", program="p", year=1, credit_limit=30)

    reason = _unlock_reason(student, "A100")

    assert "unlock" not in reason.lower()
    assert "available" not in reason
    assert reason == "1 later course depends on it."


def test_claims_unlock_when_remaining_prerequisites_are_satisfied():
    student = Student(
        id="s",
        program="p",
        year=1,
        credit_limit=30,
        completed=(CompletedCourse(code="B200", grade="A", passed=True),),
    )

    assert "C300" in _unlock_reason(student, "A100")


def test_course_without_dependents_has_no_unlock_signal():
    student = Student(id="s", program="p", year=1, credit_limit=30)

    rec = score_course("D400", student, _unlock_catalog())

    assert not any(s.signal == "unlocks_courses" for s in rec.signals)


def test_locked_study_plan_course_still_ranks_above_eligible_non_plan_courses():
    courses = {
        "LOCK": Course("LOCK", "Locked", 5),
        "PRE": Course("PRE", "Prerequisite", 5),
        "HUB": Course("HUB", "Hub", 5, kind=CourseKind.MANDATORY),
        **{f"D{i}": Course(f"D{i}", f"D{i}", 5) for i in range(6)},
    }
    sections = [section(code + "-1N", code, SectionKind.LECTURE) for code in courses]
    catalog = Catalog(
        courses=courses,
        sections={s.id: s for s in sections},
        prerequisites={
            "LOCK": PrerequisiteRule(course_code="LOCK", requires=("PRE",)),
            **{f"D{i}": PrerequisiteRule(course_code=f"D{i}", requires=("HUB",)) for i in range(6)},
        },
    )
    student = Student("s", None, 1, 30, study_plan=("LOCK",))

    ranked = recommend_courses(student, catalog, include_ineligible=True, limit=50)
    by_code = {r.course_code: r for r in ranked}

    assert not by_code["LOCK"].eligible
    assert by_code["HUB"].eligible and by_code["HUB"].score > by_code["LOCK"].score
    assert ranked[0].course_code == "LOCK"
