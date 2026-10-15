"""Deterministic eligibility checking.

Every result carries its reasons: explaining *why* a course is locked is the feature, and the API
and the assistant render those same reasons rather than rebuilding an explanation of their own.
"""

from app.domain.eligibility.rules import (
    EligibilityResult,
    Reason,
    ReasonCode,
    SelectionCreditSummary,
    check_eligibility,
    check_selection,
    detect_prerequisite_cycles,
    summarize_selection_credits,
    unlocked_by,
    unlocking_power,
)

__all__ = [
    "EligibilityResult",
    "Reason",
    "ReasonCode",
    "SelectionCreditSummary",
    "check_eligibility",
    "check_selection",
    "detect_prerequisite_cycles",
    "summarize_selection_credits",
    "unlocked_by",
    "unlocking_power",
]
