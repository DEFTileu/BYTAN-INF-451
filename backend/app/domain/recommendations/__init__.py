"""Deterministic course recommendation: a transparent weighted score, not a learned model.

See ``docs/adr/0004-transparent-weighted-recommendation-scoring.md``.
"""

from app.domain.recommendations.candidates import (
    Candidate,
    CandidateOrigin,
    CandidatePool,
    ExcludedCourse,
    build_candidate_pool,
)
from app.domain.recommendations.scoring import (
    SIGNAL_WEIGHTS,
    Recommendation,
    SignalContribution,
    recommend_courses,
    score_course,
)

__all__ = [
    "SIGNAL_WEIGHTS",
    "Candidate",
    "CandidateOrigin",
    "CandidatePool",
    "ExcludedCourse",
    "Recommendation",
    "SignalContribution",
    "build_candidate_pool",
    "recommend_courses",
    "score_course",
]
