"""Recommendation API models.

Every recommendation ships the signals that produced its score; the UI renders those rather than
inventing an explanation of its own.
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field

from app.domain.recommendations import Recommendation, SignalContribution
from app.schemas.eligibility import EligibilityRead
from app.schemas.registration import DataGapRead


class SignalRead(BaseModel):
    signal: str
    weight: float
    value: float
    contribution: float
    reason: str

    @classmethod
    def from_domain(cls, signal: SignalContribution) -> SignalRead:
        return cls(
            signal=signal.signal,
            weight=signal.weight,
            value=signal.value,
            contribution=signal.contribution,
            reason=signal.reason,
        )


class RecommendationRead(BaseModel):
    course_code: str
    score: float
    eligible: bool
    reasons: List[str] = Field(description="Human-readable, strongest first.")
    signals: List[SignalRead] = []
    eligibility: Optional[EligibilityRead] = None

    @classmethod
    def from_domain(cls, recommendation: Recommendation) -> RecommendationRead:
        return cls(
            course_code=recommendation.course_code,
            score=recommendation.score,
            eligible=recommendation.eligible,
            reasons=list(recommendation.reasons),
            signals=[SignalRead.from_domain(s) for s in recommendation.signals],
            eligibility=(
                EligibilityRead.from_domain(recommendation.eligibility)
                if recommendation.eligibility is not None
                else None
            ),
        )


class CreditBudgetRead(BaseModel):
    applied: bool = Field(
        description="True when a remaining-credits budget was supplied and used for ranking."
    )
    remaining_credits: Optional[int] = Field(
        default=None, description="The remaining credits used; null when no budget was applied."
    )


class RecommendationResponse(BaseModel):
    items: List[RecommendationRead]
    credit_budget: CreditBudgetRead = Field(
        description="Whether the advisory credit-fit signal was applied. It never removes a course."
    )
    complete: bool = Field(
        description="False when data the ranking needs is missing; see missing_data."
    )
    missing_data: List[DataGapRead] = Field(
        default_factory=list,
        description="What the ranking could not know, e.g. prerequisite rules. Empty if complete.",
    )
