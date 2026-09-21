"""Recommendation scoring.

Score = weighted sum of named signals. Every signal that fired is returned with its weight and
value, so "why was this recommended?" is answered from the structure that decided the rank rather
than from a second explanation path that could drift away from it.

The weights are a **product decision** owned by the Product Owner. They are constants here, not a
tuning surface, and changing one is a scope conversation, not a commit.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from app.domain.eligibility import check_eligibility, unlocking_power
from app.domain.eligibility.rules import EligibilityResult
from app.domain.models import Catalog, CourseKind, Student

SIGNAL_WEIGHTS: Dict[str, float] = {
    # Not optional — the study plan says to take it this semester.
    "in_study_plan": 10.0,
    # A failed course blocks everything behind it; schedule it first.
    "retake_needed": 9.0,
    # A bottleneck course taken early opens more of next semester.
    "unlocks_courses": 2.0,
    # A course that does not fit the remaining budget cannot be taken at all.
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


def score_course(
    course_code: str,
    student: Student,
    catalog: Catalog,
    *,
    remaining_credits: Optional[int] = None,
) -> Recommendation:
    """Score one course for one student. Deterministic: same inputs, same score, every time."""

    course = catalog.course(course_code)
    if course is None:
        return Recommendation(course_code=course_code, score=0.0, eligible=False)

    if remaining_credits is None:
        remaining_credits = student.credit_limit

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
                reason=(
                    f"Passing it unlocks {unlocks} later course(s)."
                    if unlocks > 1
                    else "Passing it unlocks 1 later course."
                ),
            )
        )

    if course.credits <= remaining_credits:
        signals.append(
            SignalContribution(
                signal="fits_credit_budget",
                weight=SIGNAL_WEIGHTS["fits_credit_budget"],
                value=1.0,
                reason=(f"Its {course.credits} credits fit your remaining {remaining_credits}."),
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
        selected_credits=student.credit_limit - remaining_credits,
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

    Ineligible courses are excluded by default: recommending a course the student cannot register
    for is worse than recommending nothing. ``include_ineligible=True`` is for the "what should I
    work towards?" view, where the locked ones are the point.
    """

    codes = list(candidates) if candidates is not None else sorted(catalog.courses)
    scored = [
        score_course(code, student, catalog, remaining_credits=remaining_credits) for code in codes
    ]

    if not include_ineligible:
        scored = [r for r in scored if r.eligible]

    # Sort by score, then by code: a stable order the tests and the demo can rely on.
    scored.sort(key=lambda r: (-r.score, r.course_code))
    return tuple(scored[:limit])
