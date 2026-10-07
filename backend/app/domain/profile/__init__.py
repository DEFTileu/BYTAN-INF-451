"""Academic progress derived from a student's own transcript.

Separate from ``app.domain.eligibility``: eligibility asks "may I take this course?", this asks
"what have I already done?". Earned credits are informational and do not restrict registration.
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
