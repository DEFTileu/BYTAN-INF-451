"""Deterministic eligibility checking.

The SDU portal already hides courses a student cannot take. What it does not do is say *why*, or
say what taking a course would unlock. That explanation is the feature, so every result here
carries its reasons, and the API and the assistant both render those same reasons rather than
rebuilding an explanation that could disagree with the verdict.
"""

from app.domain.eligibility.rules import (
    EligibilityResult,
    Reason,
    ReasonCode,
    check_eligibility,
    check_selection,
    detect_prerequisite_cycles,
    unlocked_by,
    unlocking_power,
)

__all__ = [
    "EligibilityResult",
    "Reason",
    "ReasonCode",
    "check_eligibility",
    "check_selection",
    "detect_prerequisite_cycles",
    "unlocked_by",
    "unlocking_power",
]
