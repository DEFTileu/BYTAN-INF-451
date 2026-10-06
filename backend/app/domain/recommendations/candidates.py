"""The pool of courses a student could take this semester, built before anything is ranked.

Ranking (``scoring``) orders courses; this module only decides which courses are in the running and
says why each of the others is not.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from enum import Enum
from typing import List, Tuple

from app.domain.eligibility import ReasonCode, check_eligibility
from app.domain.eligibility.rules import EligibilityResult, Reason
from app.domain.models import Catalog, Student


class CandidateOrigin(str, Enum):
    NEW = "new"
    RETAKE = "retake"


@dataclass(frozen=True)
class Candidate:
    course_code: str
    origin: CandidateOrigin
    in_study_plan: bool
    open_section_count: int
    eligibility: EligibilityResult


@dataclass(frozen=True)
class ExcludedCourse:
    course_code: str
    reasons: Tuple[Reason, ...]


@dataclass(frozen=True)
class CandidatePool:
    candidates: Tuple[Candidate, ...] = ()
    excluded: Tuple[ExcludedCourse, ...] = ()

    @property
    def candidate_codes(self) -> Tuple[str, ...]:
        return tuple(c.course_code for c in self.candidates)


def build_candidate_pool(student: Student, catalog: Catalog) -> CandidatePool:
    """Split the catalog (plus any study-plan course missing from it) into candidates and excluded.

    A course is a candidate when it is offered this semester (has at least one section, full or
    not), is not already passed, has its prerequisites passed and its co-requisites passed or
    themselves takeable, and fits the credit limit together with its required co-requisites.
    A failed, not-yet-passed course is
    a candidate flagged as a retake. Both lists are sorted by course code: this is not a ranking.
    """

    codes = sorted(set(catalog.courses) | set(student.study_plan))
    offered = {code for code in codes if catalog.sections_for(code)}

    # Co-requisites are checked against a cart that starts as every offered course and only
    # shrinks: drop each failing course until stable, so a chain is only as takeable as its end.
    takeable = tuple(sorted(offered))
    while True:
        kept = tuple(
            code for code in takeable if _check_bundle(code, student, catalog, takeable).eligible
        )
        if kept == takeable:
            break
        takeable = kept

    candidates: List[Candidate] = []
    excluded: List[ExcludedCourse] = []
    for code in codes:
        result = _check_bundle(code, student, catalog, takeable)
        blocking = list(result.blocking_reasons)
        if code not in offered and catalog.course(code) is not None:
            blocking.append(
                Reason(
                    code=ReasonCode.NOT_OFFERED,
                    message=f"{code} has no sections this semester.",
                    blocking=True,
                    courses=(code,),
                )
            )
        if blocking:
            excluded.append(ExcludedCourse(course_code=code, reasons=tuple(blocking)))
            continue
        candidates.append(
            Candidate(
                course_code=code,
                origin=(
                    CandidateOrigin.RETAKE if code in student.failed_codes else CandidateOrigin.NEW
                ),
                in_study_plan=code in student.study_plan,
                open_section_count=sum(1 for s in catalog.sections_for(code) if not s.is_full),
                eligibility=result,
            )
        )
    return CandidatePool(candidates=tuple(candidates), excluded=tuple(excluded))


def _check_bundle(
    code: str, student: Student, catalog: Catalog, takeable: Tuple[str, ...]
) -> EligibilityResult:
    result = check_eligibility(code, student, catalog, selected_codes=takeable)
    if not result.eligible or student.credit_limit is None:
        return result
    bundle = set()
    pending = [code]
    while pending:
        current = pending.pop()
        if current in bundle or current in student.passed_codes:
            continue
        bundle.add(current)
        pending.extend(catalog.rule(current).corequires)
    total = sum(
        course.credits for current in bundle if (course := catalog.course(current)) is not None
    )
    if total <= student.credit_limit:
        return result
    reason = Reason(
        code=ReasonCode.CREDIT_LIMIT_EXCEEDED,
        message=(
            f"{code} and its required co-requisites total {total} credits, over your "
            f"{student.credit_limit}-credit limit."
        ),
        blocking=True,
        courses=tuple(sorted(bundle)),
        details={"bundle_credits": total, "credit_limit": student.credit_limit},
    )
    return replace(result, eligible=False, reasons=(*result.reasons, reason))
