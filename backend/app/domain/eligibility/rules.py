"""Eligibility rules. Pure functions.

A verdict is ``eligible`` plus the reasons that produced it. Never a bare boolean: "locked" with no
reason is what the SDU portal already does.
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
    UNKNOWN_COURSE = "unknown_course"
    NOT_OFFERED = "not_offered"
    PREREQUISITES_SATISFIED = "prerequisites_satisfied"
    IN_STUDY_PLAN = "in_study_plan"
    RETAKE_AVAILABLE = "retake_available"
    DATA_UNAVAILABLE = "data_unavailable"
    CREDIT_LIMIT_EXCEEDED = "credit_limit_exceeded"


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
    complete: bool = True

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


@dataclass(frozen=True)
class SelectionCreditSummary:
    """Advisory total for a tentative selection; it never decides eligibility."""

    selected_credits: int
    credit_limit: Optional[int]
    limit_known: bool
    exceeded_by: int
    limit_exceeded: bool
    complete: bool
    unknown_course_codes: Tuple[str, ...] = ()
    reasons: Tuple[Reason, ...] = ()


def summarize_selection_credits(
    course_codes: Sequence[str], student: Student, catalog: Catalog
) -> SelectionCreditSummary:
    """Count each known course once, including locked and already-passed courses.

    Unknown courses make the total incomplete; they never silently count as zero credits. An
    unknown limit is reported as unknown, never as zero or unlimited, and cannot be exceeded.
    The existing ordered eligibility verdicts remain a separate assessment.
    """
    credits = 0
    unknown: List[str] = []
    for code in dict.fromkeys(course_codes):
        course = catalog.course(code)
        if course is None:
            unknown.append(code)
        else:
            credits += course.credits

    limit = student.credit_limit if student.credit_limit_known else None
    limit_known = limit is not None
    exceeded_by = max(0, credits - limit) if limit is not None else 0
    reasons: List[Reason] = []
    if exceeded_by:
        reasons.append(
            Reason(
                code=ReasonCode.CREDIT_LIMIT_EXCEEDED,
                message=(
                    f"Your selection totals {credits} known credits, exceeding your "
                    f"{limit}-credit semester limit by {exceeded_by}. "
                    "Remove courses to bring the selection within your limit."
                ),
                details={
                    "selected_credits": credits,
                    "credit_limit": limit,
                    "exceeded_by": exceeded_by,
                },
            )
        )
    if not limit_known:
        reasons.append(
            Reason(
                code=ReasonCode.DATA_UNAVAILABLE,
                message="Your semester credit limit is not known, so the total cannot be checked.",
            )
        )
    if unknown:
        reasons.append(
            Reason(
                code=ReasonCode.UNKNOWN_COURSE,
                message=(
                    f"Credits could not be checked for {', '.join(unknown)}. "
                    "The selection credit total is incomplete."
                ),
                courses=tuple(unknown),
            )
        )
    return SelectionCreditSummary(
        selected_credits=credits,
        credit_limit=limit,
        limit_known=limit_known,
        exceeded_by=exceeded_by,
        limit_exceeded=bool(exceeded_by),
        complete=not unknown,
        unknown_course_codes=tuple(unknown),
        reasons=tuple(reasons),
    )


def _titled(catalog: Catalog, code: str) -> str:
    course = catalog.course(code)
    return f"{code} ({course.title})" if course else code


def check_eligibility(
    course_code: str,
    student: Student,
    catalog: Catalog,
    *,
    selected_codes: Sequence[str] = (),
) -> EligibilityResult:
    """Decide whether ``student`` may register for ``course_code`` this semester.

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

    complete = True
    if not any(r.blocking for r in reasons):
        missing_fields = []
        if not catalog.prerequisites_known:
            missing_fields.append("prerequisites")
        if missing_fields:
            complete = False
            reasons.append(
                Reason(
                    code=ReasonCode.DATA_UNAVAILABLE,
                    message="Eligibility cannot be confirmed: "
                    + ", ".join(missing_fields)
                    + " are unavailable.",
                    blocking=True,
                    courses=(course_code,),
                    details={"missing_fields": missing_fields},
                )
            )
    eligible = not any(r.blocking for r in reasons)
    return EligibilityResult(
        course_code=course_code, eligible=eligible, reasons=tuple(reasons), complete=complete
    )


def check_selection(
    course_codes: Sequence[str],
    student: Student,
    catalog: Catalog,
) -> Tuple[EligibilityResult, ...]:
    """Check a whole cart, including whether its co-requisites are themselves eligible."""

    results = [
        check_eligibility(code, student, catalog, selected_codes=course_codes)
        for code in dict.fromkeys(course_codes)
    ]
    # A listed co-requisite only satisfies the cart when its own verdict survives validation.
    while True:
        surviving = tuple(result.course_code for result in results if result.eligible)
        changed = False
        for index, result in enumerate(results):
            if not result.eligible:
                continue
            checked = check_eligibility(
                result.course_code, student, catalog, selected_codes=surviving
            )
            if not checked.eligible:
                results[index] = checked
                changed = True
        if not changed:
            break
    return tuple(results)


def unlocked_by(
    course_code: str,
    student: Student,
    catalog: Catalog,
) -> Tuple[str, ...]:
    """Courses whose every prerequisite is satisfied once ``course_code`` is passed.

    Direct successors only: a course two levels away is unlocked by the intermediate one.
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

    A recommendation signal: a bottleneck course is worth more early than a leaf course.
    """

    return sum(1 for rule in catalog.prerequisites.values() if course_code in rule.requires)


def detect_prerequisite_cycles(catalog: Catalog) -> Tuple[Tuple[str, ...], ...]:
    """Find cycles in the prerequisite graph.

    A cycle is a data error: it makes a course permanently unreachable. Surfaced so the import can
    be fixed rather than silently returning an empty recommendation list.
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
