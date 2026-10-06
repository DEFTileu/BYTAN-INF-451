"""Student profile endpoints: the stored program, year, credit budget and transcript."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.auth import get_optional_account
from app.api.dependencies.services import get_profile_service, get_transcript_service
from app.models.account import AccountModel
from app.schemas.common import STUDENT_ID_DESCRIPTION, profile_source_for
from app.schemas.profile import StudentProfileRead
from app.schemas.transcript import StudentTranscriptRead
from app.services.profile import ProfileService
from app.services.transcript import TranscriptService

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get(
    "/transcript",
    response_model=StudentTranscriptRead,
    operation_id="get_live_transcript",
    summary="Read the signed-in SDU student's semester transcript",
)
def get_live_transcript(
    service: TranscriptService = Depends(get_transcript_service),
) -> StudentTranscriptRead:
    return StudentTranscriptRead.from_domain(service.read())


@router.get(
    "",
    response_model=StudentProfileRead,
    operation_id="get_student_profile",
    summary="Get the student's program, credit budget and transcript",
)
def get_student_profile(
    student_id: Optional[str] = Query(default=None, description=STUDENT_ID_DESCRIPTION),
    account: Optional[AccountModel] = Depends(get_optional_account),
    service: ProfileService = Depends(get_profile_service),
) -> StudentProfileRead:
    # The route does not choose between the account and the fixture; the order of preference is a
    # rule, and it lives in app.services.students.StudentResolver.
    source = profile_source_for(account.auth_method if account else "local")
    progress = service.progress(student_id=student_id, account=account)
    return StudentProfileRead.from_domain(progress, source)
