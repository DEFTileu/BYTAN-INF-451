"""Eligibility endpoints. A negative verdict is a 200, not an error."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.services import get_eligibility_service
from app.schemas.eligibility import (
    EligibilityCheckRequest,
    EligibilityCheckResponse,
    EligibilityRead,
    SelectionCreditSummaryRead,
)
from app.services.eligibility import EligibilityService

router = APIRouter(prefix="/eligibility", tags=["eligibility"])


@router.get(
    "/{course_code}",
    response_model=EligibilityRead,
    operation_id="check_eligibility",
    summary="Check whether the student may register for one course",
)
def check_eligibility(
    course_code: str,
    student_id: Optional[str] = Query(default=None),
    service: EligibilityService = Depends(get_eligibility_service),
) -> EligibilityRead:
    return EligibilityRead.from_domain(service.check(course_code, student_id=student_id))


@router.post(
    "/check",
    response_model=EligibilityCheckResponse,
    operation_id="check_eligibility_for_selection",
    summary="Check course eligibility and summarize all selected credits",
)
def check_eligibility_for_selection(
    payload: EligibilityCheckRequest,
    service: EligibilityService = Depends(get_eligibility_service),
) -> EligibilityCheckResponse:
    results, summary = service.check_with_summary(
        payload.course_codes, student_id=payload.student_id
    )
    return EligibilityCheckResponse(
        results=[EligibilityRead.from_domain(r) for r in results],
        credit_summary=SelectionCreditSummaryRead.from_domain(summary),
    )


@router.get(
    "/{course_code}/unlocks",
    response_model=List[str],
    operation_id="list_unlocked_courses",
    summary="Courses that become reachable once this one is passed",
)
def list_unlocked_courses(
    course_code: str,
    student_id: Optional[str] = Query(default=None),
    service: EligibilityService = Depends(get_eligibility_service),
) -> List[str]:
    return service.unlocked_by(course_code, student_id=student_id)
