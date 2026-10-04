"""Candidate pool: which courses are in the running before ranking, and why the rest are not."""

from __future__ import annotations

from dataclasses import replace

from app.domain.eligibility import ReasonCode
from app.domain.models import (
    Catalog,
    CompletedCourse,
    Course,
    PrerequisiteRule,
    SectionKind,
    Student,
)
from app.domain.recommendations import CandidateOrigin, build_candidate_pool
from tests.conftest import section


def _student(**changes) -> Student:
    base = Student(id="s", program="p", year=2, credit_limit=20)
    return replace(base, **changes)


def _catalog(*codes: str, **rules: PrerequisiteRule) -> Catalog:
    sections = [section(f"{c}-N1", c, SectionKind.LECTURE) for c in codes]
    return Catalog(
        courses={c: Course(code=c, title=c, credits=5) for c in codes},
        sections={s.id: s for s in sections},
        prerequisites=dict(rules),
    )


def _reasons(pool, code):
    return {r.code for e in pool.excluded if e.course_code == code for r in e.reasons}


def test_offered_course_with_met_prerequisites_is_a_candidate():
    catalog = _catalog("A1", "B2", B2=PrerequisiteRule(course_code="B2", requires=("A1",)))
    student = _student(completed=(CompletedCourse(code="A1"),))

    pool = build_candidate_pool(student, catalog)

    assert pool.candidate_codes == ("B2",)


def test_passed_course_is_excluded_with_a_reason():
    pool = build_candidate_pool(_student(completed=(CompletedCourse(code="A1"),)), _catalog("A1"))

    assert pool.candidates == ()
    assert _reasons(pool, "A1") == {ReasonCode.ALREADY_PASSED}


def test_unmet_prerequisite_is_excluded_and_names_the_missing_course():
    catalog = _catalog("A1", "B2", B2=PrerequisiteRule(course_code="B2", requires=("A1",)))

    pool = build_candidate_pool(_student(), catalog)

    assert pool.candidate_codes == ("A1",)
    excluded = next(e for e in pool.excluded if e.course_code == "B2")
    assert excluded.reasons[0].code == ReasonCode.MISSING_PREREQUISITE
    assert excluded.reasons[0].courses == ("A1",)


def test_failed_course_is_a_retake_candidate():
    student = _student(completed=(CompletedCourse(code="A1", grade="F", passed=False),))

    pool = build_candidate_pool(student, _catalog("A1"))

    assert [c.origin for c in pool.candidates] == [CandidateOrigin.RETAKE]


def test_failed_then_passed_is_not_a_retake_any_more():
    student = _student(
        completed=(
            CompletedCourse(code="A1", grade="F", passed=False),
            CompletedCourse(code="A1", grade="B", passed=True),
        )
    )

    pool = build_candidate_pool(student, _catalog("A1"))

    assert pool.candidates == ()
    assert _reasons(pool, "A1") == {ReasonCode.ALREADY_PASSED}


def test_course_without_sections_is_not_offered():
    catalog = _catalog("A1")
    catalog = replace(
        catalog, courses={**catalog.courses, "Z9": Course(code="Z9", title="Z9", credits=5)}
    )

    pool = build_candidate_pool(_student(), catalog)

    assert pool.candidate_codes == ("A1",)
    assert _reasons(pool, "Z9") == {ReasonCode.NOT_OFFERED}


def test_exactly_full_section_still_counts_as_offered():
    full = section("A1-N1", "A1", SectionKind.LECTURE, capacity=10, enrolled=10)
    catalog = Catalog(
        courses={"A1": Course(code="A1", title="A1", credits=5)}, sections={full.id: full}
    )

    pool = build_candidate_pool(_student(), catalog)

    assert pool.candidate_codes == ("A1",)
    assert pool.candidates[0].open_section_count == 0


def test_open_section_count_ignores_full_sections():
    full = section("A1-N1", "A1", SectionKind.LECTURE, capacity=10, enrolled=10)
    open_ = section("A1-N2", "A1", SectionKind.LECTURE, capacity=10, enrolled=9)
    catalog = Catalog(
        courses={"A1": Course(code="A1", title="A1", credits=5)},
        sections={full.id: full, open_.id: open_},
    )

    assert build_candidate_pool(_student(), catalog).candidates[0].open_section_count == 1


def test_course_larger_than_the_credit_limit_is_excluded():
    pool = build_candidate_pool(_student(credit_limit=4), _catalog("A1"))

    assert _reasons(pool, "A1") == {ReasonCode.CREDIT_LIMIT_EXCEEDED}


def test_course_exactly_at_the_credit_limit_is_a_candidate():
    assert build_candidate_pool(_student(credit_limit=5), _catalog("A1")).candidate_codes == ("A1",)


def test_corequisite_that_is_itself_takeable_does_not_lock_the_course():
    catalog = _catalog("A1", "B2", B2=PrerequisiteRule(course_code="B2", corequires=("A1",)))

    assert build_candidate_pool(_student(), catalog).candidate_codes == ("A1", "B2")


def test_corequisite_that_is_not_takeable_locks_the_course():
    catalog = _catalog(
        "A1",
        "B2",
        "C3",
        A1=PrerequisiteRule(course_code="A1", requires=("C3",)),
        B2=PrerequisiteRule(course_code="B2", corequires=("A1",)),
    )
    student = _student(completed=(CompletedCourse(code="C3"),))
    catalog = replace(catalog, sections={k: v for k, v in catalog.sections.items() if k != "A1-N1"})

    pool = build_candidate_pool(student, catalog)

    assert _reasons(pool, "B2") == {ReasonCode.MISSING_COREQUISITE}


def test_offered_corequisite_locked_by_a_prerequisite_locks_the_course():
    catalog = _catalog(
        "A1",
        "B2",
        "X9",
        A1=PrerequisiteRule(course_code="A1", requires=("X9",)),
        B2=PrerequisiteRule(course_code="B2", corequires=("A1",)),
    )

    pool = build_candidate_pool(_student(), catalog)

    assert pool.candidate_codes == ("X9",)
    assert _reasons(pool, "A1") == {ReasonCode.MISSING_PREREQUISITE}
    assert _reasons(pool, "B2") == {ReasonCode.MISSING_COREQUISITE}


def test_corequisite_chain_ending_in_a_locked_course_excludes_the_whole_chain():
    catalog = _catalog(
        "A1",
        "B2",
        "C3",
        "X9",
        A1=PrerequisiteRule(course_code="A1", corequires=("B2",)),
        B2=PrerequisiteRule(course_code="B2", corequires=("C3",)),
        C3=PrerequisiteRule(course_code="C3", requires=("X9",)),
    )

    pool = build_candidate_pool(_student(), catalog)

    assert pool.candidate_codes == ("X9",)
    assert {e.course_code for e in pool.excluded} == {"A1", "B2", "C3"}


def test_mutual_corequisites_that_are_both_takeable_are_both_candidates():
    catalog = _catalog(
        "A1",
        "B2",
        A1=PrerequisiteRule(course_code="A1", corequires=("B2",)),
        B2=PrerequisiteRule(course_code="B2", corequires=("A1",)),
    )

    assert build_candidate_pool(_student(), catalog).candidate_codes == ("A1", "B2")


def test_mutual_corequisites_with_one_locked_are_both_excluded():
    catalog = _catalog(
        "A1",
        "B2",
        "X9",
        A1=PrerequisiteRule(course_code="A1", corequires=("B2",)),
        B2=PrerequisiteRule(course_code="B2", corequires=("A1",), requires=("X9",)),
    )

    pool = build_candidate_pool(_student(), catalog)

    assert pool.candidate_codes == ("X9",)
    assert {e.course_code for e in pool.excluded} == {"A1", "B2"}


def test_course_whose_corequisite_was_already_passed_is_a_candidate():
    catalog = _catalog("A1", "B2", B2=PrerequisiteRule(course_code="B2", corequires=("A1",)))
    student = _student(completed=(CompletedCourse(code="A1"),))

    assert build_candidate_pool(student, catalog).candidate_codes == ("B2",)


def test_study_plan_course_missing_from_the_catalog_is_excluded_as_unknown():
    pool = build_candidate_pool(_student(study_plan=("GHOST1",)), _catalog("A1"))

    assert _reasons(pool, "GHOST1") == {ReasonCode.UNKNOWN_COURSE}


def test_study_plan_membership_is_flagged_not_required():
    pool = build_candidate_pool(_student(study_plan=("A1",)), _catalog("A1", "B2"))

    assert {c.course_code: c.in_study_plan for c in pool.candidates} == {"A1": True, "B2": False}


def test_empty_catalog_gives_an_empty_pool():
    pool = build_candidate_pool(_student(), Catalog())

    assert pool.candidates == () and pool.excluded == ()


def test_every_course_is_either_a_candidate_or_excluded_exactly_once(student, catalog):
    pool = build_candidate_pool(student, catalog)

    seen = list(pool.candidate_codes) + [e.course_code for e in pool.excluded]
    assert sorted(seen) == sorted(set(catalog.courses) | set(student.study_plan))
    assert len(seen) == len(set(seen))


def test_synthetic_student_pool(student, catalog):
    pool = build_candidate_pool(student, catalog)

    assert "INF271" in pool.candidate_codes
    assert next(c for c in pool.candidates if c.course_code == "INF271").origin == (
        CandidateOrigin.RETAKE
    )
    assert "INF451" not in pool.candidate_codes
    assert _reasons(pool, "INF451") >= {ReasonCode.MISSING_PREREQUISITE}
    assert _reasons(pool, "INF151") >= {ReasonCode.ALREADY_PASSED}


def test_pool_is_deterministic(student, catalog):
    assert build_candidate_pool(student, catalog) == build_candidate_pool(student, catalog)


def test_required_corequisite_bundle_must_fit_the_credit_budget():
    catalog = _catalog("A1", "B2", A1=PrerequisiteRule("A1", corequires=("B2",)))

    pool = build_candidate_pool(_student(credit_limit=5), catalog)

    assert pool.candidate_codes == ("B2",)
    assert _reasons(pool, "A1") == {ReasonCode.CREDIT_LIMIT_EXCEEDED}
    reason = next(e.reasons[0] for e in pool.excluded if e.course_code == "A1")
    assert reason.courses == ("A1", "B2")
    assert reason.details["bundle_credits"] == 10


def test_reciprocal_corequisites_cannot_bypass_the_combined_budget():
    catalog = _catalog(
        "A1",
        "B2",
        A1=PrerequisiteRule("A1", corequires=("B2",)),
        B2=PrerequisiteRule("B2", corequires=("A1",)),
    )

    pool = build_candidate_pool(_student(credit_limit=5), catalog)

    assert pool.candidates == ()
    assert all(ReasonCode.MISSING_COREQUISITE in _reasons(pool, code) for code in ("A1", "B2"))


def test_transitive_corequisite_bundle_counts_each_course_once():
    catalog = _catalog(
        "A1",
        "B2",
        "C3",
        A1=PrerequisiteRule("A1", corequires=("B2", "C3")),
        B2=PrerequisiteRule("B2", corequires=("C3",)),
    )

    tight = build_candidate_pool(_student(credit_limit=10), catalog)
    exact = build_candidate_pool(_student(credit_limit=15), catalog)

    assert tight.candidate_codes == ("B2", "C3")
    assert _reasons(tight, "A1") == {ReasonCode.CREDIT_LIMIT_EXCEEDED}
    assert exact.candidate_codes == ("A1", "B2", "C3")


def test_passed_corequisites_do_not_consume_the_remaining_budget():
    catalog = _catalog("A1", "B2", A1=PrerequisiteRule("A1", corequires=("B2",)))
    student = _student(credit_limit=5, completed=(CompletedCourse("B2", passed=True),))

    assert build_candidate_pool(student, catalog).candidate_codes == ("A1",)
