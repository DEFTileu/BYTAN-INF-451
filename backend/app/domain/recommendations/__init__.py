"""Deterministic course recommendation.

A transparent weighted score, not a learned model — see
``docs/adr/0004-transparent-weighted-recommendation-scoring.md``. Every recommendation carries the
signals that produced it, and that same structure is what the UI and the assistant render, so the
explanation cannot disagree with the ranking.
"""

from app.domain.recommendations.scoring import (
    SIGNAL_WEIGHTS,
    Recommendation,
    SignalContribution,
    recommend_courses,
    score_course,
)

__all__ = [
    "SIGNAL_WEIGHTS",
    "Recommendation",
    "SignalContribution",
    "recommend_courses",
    "score_course",
]
