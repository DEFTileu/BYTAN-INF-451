"""Deterministic conflict detection and timetable construction.

The hard part of SDU registration is not *what* to take — the study plan says that — but which
combination of lecture (``N``) and practice (``P``) sections fits together. That search is here.
"""

from app.domain.timetable.conflicts import Conflict, find_conflicts, sections_conflict
from app.domain.timetable.solver import (
    BlockingPair,
    ScoredTimetable,
    TimetableSearchResult,
    build_timetables,
    score_timetable,
)

__all__ = [
    "BlockingPair",
    "Conflict",
    "ScoredTimetable",
    "TimetableSearchResult",
    "build_timetables",
    "find_conflicts",
    "score_timetable",
    "sections_conflict",
]
