"""Student profile endpoints: the stored program, year, credit budget and transcript."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.services import get_profile_service
from app.schemas.profile import StudentProfileRead
from app.services.profile import ProfileService

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get(
    "",
    response_model=StudentProfileRead,
    operation_id="get_student_profile",
    summary="Get the student's program, credit budget and transcript",
)
def get_student_profile(
    student_id: Optional[str] = Query(
        default=None,
        description=(
            "Which student to read. Omitted falls back to the fixture's default student, matching "
            "the eligibility and recommendation endpoints. An account is not yet linked to a "
            "student record, so this cannot be derived from the session (BYTAN-18)."
        ),
    ),
    service: ProfileService = Depends(get_profile_service),
) -> StudentProfileRead:
    return StudentProfileRead.from_domain(service.progress(student_id=student_id))
