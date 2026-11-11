"""Recommendation scoring: a weighted sum of named signals.

Every signal that fired is returned with its weight, so "why was this recommended?" comes from the
structure that produced the rank. The weights are a product decision owned by the Product Owner.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import Dict, List, Optional, Tuple

from app.domain.eligibility import check_eligibility, unlocked_by, unlocking_power
from app.domain.eligibility.rules import EligibilityResult, ReasonCode
from app.domain.models import Catalog, CourseKind, Student
from app.domain.recommendations.candidates import build_candidate_pool

SIGNAL_WEIGHTS: Dict[str, float] = {
    # Not optional — the study plan says to take it this semester.
    "in_study_plan": 10.0,
    # A failed course blocks everything behind it; schedule it first.
    "retake_needed": 9.0,
    # A bottleneck course taken early opens more of next semester.
    "unlocks_courses": 2.0,
    # Advisory: it reorders, it never excludes a course that does not fit.
    "fits_credit_budget": 4.0,
    # The student's stated preference — real, but it does not outrank the study plan.
    "matches_interest": 3.0,
    # Mandatory-but-not-planned still beats a free elective.
    "mandatory_course": 2.0,
}


@dataclass(frozen=True)
class SignalContribution:
    """One signal that fired, with what it contributed and why."""

    signal: str
    weight: float
    value: float
    reason: str

    @property
    def contribution(self) -> float:
        return self.weight * self.value


@dataclass(frozen=True)
class Recommendation:
    course_code: str
    score: float
    eligible: bool
    signals: Tuple[SignalContribution, ...] = ()
    eligibility: Optional[EligibilityResult] = None

    @property
    def reasons(self) -> Tuple[str, ...]:
        """Human-readable reasons, strongest first. This is what the UI renders."""

        ordered = sorted(self.signals, key=lambda s: -s.contribution)
        return tuple(s.reason for s in ordered if s.contribution > 0)


def _dependents_reason(dependents: int, newly_eligible: Tuple[str, ...], catalog: Catalog) -> str:
    """Outdegree says how many courses depend on this one; only ``unlocked_by`` says what opens."""

    text = (
        f"{dependents} later course(s) depend on it."
        if dependents > 1
        else "1 later course depends on it."
    )
    if newly_eligible:
        listed = ", ".join(
            f"{code} ({course.title})" if (course := catalog.course(code)) else code
            for code in newly_eligible
        )
        text += f" Passing it would make {listed} available."
    return text


def score_course(
    course_code: str,
    student: Student,
    catalog: Catalog,
    *,
    remaining_credits: Optional[int] = None,
) -> Recommendation:
    """Score one course for one student. Deterministic.

    ``remaining_credits`` is the student's remaining credit budget when it is known. Without it the
    credit signal stays silent; a course that does not fit simply does not earn it.
    """

    course = catalog.course(course_code)
    if course is None:
        return Recommendation(course_code=course_code, score=0.0, eligible=False)

    signals: List[SignalContribution] = []

    if course_code in student.study_plan:
        signals.append(
            SignalContribution(
                signal="in_study_plan",
                weight=SIGNAL_WEIGHTS["in_study_plan"],
                value=1.0,
                reason="It is in your study plan for this semester.",
            )
        )

    if course_code in student.failed_codes:
        signals.append(
            SignalContribution(
                signal="retake_needed",
                weight=SIGNAL_WEIGHTS["retake_needed"],
                value=1.0,
                reason="You need to retake it, and courses behind it are waiting.",
            )
        )

    unlocks = unlocking_power(course_code, catalog)
    if unlocks:
        signals.append(
            SignalContribution(
                signal="unlocks_courses",
                weight=SIGNAL_WEIGHTS["unlocks_courses"],
                value=float(unlocks),
                reason=_dependents_reason(
                    unlocks, unlocked_by(course_code, student, catalog), catalog
                ),
            )
        )

    if remaining_credits is not None and course.credits <= remaining_credits:
        signals.append(
            SignalContribution(
                signal="fits_credit_budget",
                weight=SIGNAL_WEIGHTS["fits_credit_budget"],
                value=1.0,
                reason=f"Its {course.credits} credits fit your remaining {remaining_credits}.",
            )
        )

    if course.department and course.department in student.interests:
        signals.append(
            SignalContribution(
                signal="matches_interest",
                weight=SIGNAL_WEIGHTS["matches_interest"],
                value=1.0,
                reason=f"It matches your stated interest in {course.department}.",
            )
        )

    if course.kind == CourseKind.MANDATORY and course_code not in student.study_plan:
        signals.append(
            SignalContribution(
                signal="mandatory_course",
                weight=SIGNAL_WEIGHTS["mandatory_course"],
                value=1.0,
                reason="It is mandatory for your program.",
            )
        )

    eligibility = check_eligibility(
        course_code,
        student,
        catalog,
    )

    score = sum(s.contribution for s in signals)
    return Recommendation(
        course_code=course_code,
        score=score,
        eligible=eligibility.eligible,
        signals=tuple(signals),
        eligibility=eligibility,
    )


def recommend_courses(
    student: Student,
    catalog: Catalog,
    *,
    candidates: Optional[Sequence[str]] = None,
    remaining_credits: Optional[int] = None,
    include_ineligible: bool = False,
    limit: int = 10,
) -> Tuple[Recommendation, ...]:
    """Rank courses for this student, best first.

    Ineligible courses are excluded by default; ``include_ineligible`` is for the
    "what should I work towards?" view. A study-plan course is always ranked above every course
    outside the plan, whatever the other signals add up to; inside each group the order is by score,
    then course code. ``remaining_credits`` only reorders; it never removes a course.
    """

    pool = build_candidate_pool(student, catalog) if candidates is None else None
    codes = (
        list(dict.fromkeys(candidates))
        if candidates is not None
        else sorted(catalog.courses)
        if include_ineligible
        else list(pool.candidate_codes)
    )
    scored = [
        score_course(code, student, catalog, remaining_credits=remaining_credits) for code in codes
    ]
    if pool is not None:
        eligibility = {
            candidate.course_code: candidate.eligibility for candidate in pool.candidates
        }
        for excluded in pool.excluded:
            eligibility[excluded.course_code] = EligibilityResult(
                course_code=excluded.course_code,
                eligible=False,
                reasons=excluded.reasons,
                complete=not any(r.code == ReasonCode.DATA_UNAVAILABLE for r in excluded.reasons),
            )
        reconciled = []
        for item in scored:
            verdict = eligibility.get(item.course_code)
            if verdict is not None:
                item = replace(item, eligible=verdict.eligible, eligibility=verdict)
            reconciled.append(item)
        scored = reconciled

    if not include_ineligible:
        scored = [r for r in scored if r.eligible]

    # The plan flag is a sort key, not a weight: no sum of other signals can outrank the plan.
    scored.sort(key=lambda r: (r.course_code not in student.study_plan, -r.score, r.course_code))
    return tuple(scored[:limit])
