"""Eligibility rules.

Pure functions. A verdict is ``eligible`` plus the list of reasons that produced it — blocking
reasons when locked, supporting reasons when open. Never return a bare boolean: "locked" alone is
what the portal already does.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, List, Optional, Set, Tuple

from app.domain.models import Catalog, Course, Student


class ReasonCode(str, Enum):
    """Stable identifiers. The UI and the assistant branch on these, not on the message."""

    MISSING_PREREQUISITE = "missing_prerequisite"
    MISSING_COREQUISITE = "missing_corequisite"
    ALREADY_PASSED = "already_passed"
    CREDIT_LIMIT_EXCEEDED = "credit_limit_exceeded"
    UNKNOWN_COURSE = "unknown_course"
    NOT_OFFERED = "not_offered"
    PREREQUISITES_SATISFIED = "prerequisites_satisfied"
    IN_STUDY_PLAN = "in_study_plan"
    RETAKE_AVAILABLE = "retake_available"


@dataclass(frozen=True)
class Reason:
    code: ReasonCode
    message: str
    blocking: bool = False
    courses: Tuple[str, ...] = ()
    details: Dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class EligibilityResult:
    course_code: str
    eligible: bool
    reasons: Tuple[Reason, ...] = ()

    @property
    def blocking_reasons(self) -> Tuple[Reason, ...]:
        return tuple(r for r in self.reasons if r.blocking)

    @property
    def missing_prerequisites(self) -> Tuple[str, ...]:
        out: List[str] = []
        for reason in self.reasons:
            if reason.code in (ReasonCode.MISSING_PREREQUISITE, ReasonCode.MISSING_COREQUISITE):
                out.extend(reason.courses)
        return tuple(out)


def _titled(catalog: Catalog, code: str) -> str:
    course = catalog.course(code)
    return f"{code} ({course.title})" if course else code


def check_eligibility(
    course_code: str,
    student: Student,
    catalog: Catalog,
    *,
    selected_credits: int = 0,
    selected_codes: Sequence[str] = (),
) -> EligibilityResult:
    """Decide whether ``student`` may register for ``course_code`` this semester.

    ``selected_credits`` is what the student has already put in the cart, so the credit limit is
    checked across the whole selection rather than one course at a time.
    ``selected_codes`` lets a co-requisite be satisfied by another course in the same cart.
    """

    course: Optional[Course] = catalog.course(course_code)
    if course is None:
        return EligibilityResult(
            course_code=course_code,
            eligible=False,
            reasons=(
                Reason(
                    code=ReasonCode.UNKNOWN_COURSE,
                    message=f"{course_code} is not in this semester's catalog.",
                    blocking=True,
                    courses=(course_code,),
                ),
            ),
        )

    reasons: List[Reason] = []
    passed = student.passed_codes
    rule = catalog.rule(course_code)

    if course_code in passed:
        reasons.append(
            Reason(
                code=ReasonCode.ALREADY_PASSED,
                message=f"You have already passed {_titled(catalog, course_code)}.",
                blocking=True,
                courses=(course_code,),
            )
        )

    missing = tuple(code for code in rule.requires if code not in passed)
    if missing:
        listed = ", ".join(_titled(catalog, code) for code in missing)
        reasons.append(
            Reason(
                code=ReasonCode.MISSING_PREREQUISITE,
                message=f"Locked: you have not passed {listed}.",
                blocking=True,
                courses=missing,
            )
        )
    elif rule.requires:
        listed = ", ".join(_titled(catalog, code) for code in rule.requires)
        reasons.append(
            Reason(
                code=ReasonCode.PREREQUISITES_SATISFIED,
                message=f"Prerequisites met: {listed}.",
                courses=rule.requires,
            )
        )

    selected = set(selected_codes)
    missing_co = tuple(
        code for code in rule.corequires if code not in passed and code not in selected
    )
    if missing_co:
        listed = ", ".join(_titled(catalog, code) for code in missing_co)
        reasons.append(
            Reason(
                code=ReasonCode.MISSING_COREQUISITE,
                message=f"Must be taken together with {listed}.",
                blocking=True,
                courses=missing_co,
            )
        )

    total = selected_credits + course.credits
    if total > student.credit_limit:
        reasons.append(
            Reason(
                code=ReasonCode.CREDIT_LIMIT_EXCEEDED,
                message=(
                    f"Adding {course_code} brings you to {total} credits, over your "
                    f"{student.credit_limit}-credit limit."
                ),
                blocking=True,
                courses=(course_code,),
                details={
                    "selected_credits": selected_credits,
                    "course_credits": course.credits,
                    "credit_limit": student.credit_limit,
                },
            )
        )

    if course_code in student.failed_codes:
        reasons.append(
            Reason(
                code=ReasonCode.RETAKE_AVAILABLE,
                message=f"You need to retake {_titled(catalog, course_code)}.",
                courses=(course_code,),
            )
        )

    if course_code in student.study_plan:
        reasons.append(
            Reason(
                code=ReasonCode.IN_STUDY_PLAN,
                message=f"{course_code} is in your study plan for this semester.",
                courses=(course_code,),
            )
        )

    eligible = not any(r.blocking for r in reasons)
    return EligibilityResult(course_code=course_code, eligible=eligible, reasons=tuple(reasons))


def check_selection(
    course_codes: Sequence[str],
    student: Student,
    catalog: Catalog,
) -> Tuple[EligibilityResult, ...]:
    """Check a whole cart, accumulating credits in the given order.

    Order matters and that is deliberate: the course that pushes the student over the limit is the
    one that gets the blocking reason, which is what a student expects when they add a fifth course.
    """

    results: List[EligibilityResult] = []
    credits = 0
    for code in course_codes:
        result = check_eligibility(
            code,
            student,
            catalog,
            selected_credits=credits,
            selected_codes=course_codes,
        )
        results.append(result)
        course = catalog.course(code)
        if result.eligible and course is not None:
            credits += course.credits
    return tuple(results)


def unlocked_by(
    course_code: str,
    student: Student,
    catalog: Catalog,
) -> Tuple[str, ...]:
    """Courses that become reachable once ``course_code`` is passed.

    "Reachable" means every prerequisite is then satisfied — the forward-planning answer the
    portal does not give. Traversal is over the direct successors only; a course two levels away
    is unlocked by the intermediate one, not by this.
    """

    passed: Set[str] = set(student.passed_codes) | {course_code}
    unlocked: List[str] = []
    for code, rule in catalog.prerequisites.items():
        if code in passed or course_code not in rule.requires:
            continue
        if all(req in passed for req in rule.requires):
            unlocked.append(code)
    return tuple(sorted(unlocked))


def unlocking_power(course_code: str, catalog: Catalog) -> int:
    """How many catalog courses list ``course_code`` as a prerequisite.

    Used as a recommendation signal: taking a bottleneck course early is worth more than taking a
    leaf course early.
    """

    return sum(1 for rule in catalog.prerequisites.values() if course_code in rule.requires)


def detect_prerequisite_cycles(catalog: Catalog) -> Tuple[Tuple[str, ...], ...]:
    """Find cycles in the prerequisite graph.

    A cycle is a data error — it makes a course permanently unreachable and would make any
    "what should I take first" answer nonsense. Surfaced so the fixture or the import can be fixed,
    rather than silently producing an empty recommendation list.
    """

    cycles: List[Tuple[str, ...]] = []
    seen: Set[str] = set()

    def walk(node: str, stack: List[str], on_stack: Set[str]) -> None:
        if node in on_stack:
            cycle = (*stack[stack.index(node) :], node)
            cycles.append(cycle)
            return
        if node in seen:
            return
        seen.add(node)
        on_stack.add(node)
        stack.append(node)
        for req in catalog.rule(node).requires:
            walk(req, stack, on_stack)
        stack.pop()
        on_stack.discard(node)

    for code in sorted(catalog.prerequisites):
        walk(code, [], set())
    return tuple(cycles)
