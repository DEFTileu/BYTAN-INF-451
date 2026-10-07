"""Recommendation endpoints."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.auth import get_optional_account
from app.api.dependencies.services import get_recommendation_service
from app.models.account import AccountModel
from app.schemas.common import STUDENT_ID_DESCRIPTION
from app.schemas.recommendations import RecommendationRead, RecommendationResponse
from app.services.recommendations import RecommendationService

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get(
    "",
    response_model=RecommendationResponse,
    operation_id="recommend_courses",
    summary="Rank courses for the student, best first, with the reasons",
)
def recommend_courses(
    student_id: Optional[str] = Query(default=None, description=STUDENT_ID_DESCRIPTION),
    remaining_credits: Optional[int] = Query(
        default=None,
        deprecated=True,
        description="Ignored for compatibility. BYTAN does not enforce credit limits.",
    ),
    include_ineligible: bool = Query(
        default=False,
        description="Include locked courses — for the 'what should I work towards?' view.",
    ),
    limit: int = Query(default=10, ge=1, le=50),
    candidates: Optional[List[str]] = Query(
        default=None, description="Restrict to these course codes. Omit to rank the whole catalog."
    ),
    account: Optional[AccountModel] = Depends(get_optional_account),
    service: RecommendationService = Depends(get_recommendation_service),
) -> RecommendationResponse:
    items = service.recommend(
        student_id=student_id,
        account=account,
        candidates=candidates,
        include_ineligible=include_ineligible,
        limit=limit,
    )
    return RecommendationResponse(items=[RecommendationRead.from_domain(r) for r in items])
