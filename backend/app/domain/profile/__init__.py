"""Academic progress derived from a student's own transcript.

Separate from ``app.domain.eligibility``: eligibility asks "may I take this course?", this asks
"what have I already done?". The credit total computed here is what the credit-limit rule and the
recommendation budget both spend.
"""

from app.domain.profile.progress import (
    CompletedCourseProgress,
    StudentProgress,
    summarize_progress,
)

__all__ = [
    "CompletedCourseProgress",
    "StudentProgress",
    "summarize_progress",
]
