"""Recommendation API models.

Every recommendation ships the signals that produced its score. The UI renders those; it never
invents an explanation of its own, because two explanation paths eventually disagree and the wrong
one ends up on screen.
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field

from app.domain.recommendations import Recommendation, SignalContribution
from app.schemas.eligibility import EligibilityRead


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


class RecommendationResponse(BaseModel):
    items: List[RecommendationRead]
