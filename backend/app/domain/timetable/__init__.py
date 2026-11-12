"""Deterministic conflict detection and timetable construction.

The study plan says what to take; the hard part is which combination of sections fits together.
"""

from app.domain.timetable.alternatives import SectionAlternatives, suggest_alternative_sections
from app.domain.timetable.completeness import IncompleteSections, find_incomplete_sections
from app.domain.timetable.conflicts import Conflict, find_conflicts, sections_conflict
from app.domain.timetable.solver import (
    BlockingCourseSet,
    BlockingPair,
    ScoredTimetable,
    TimetableSearchResult,
    build_timetables,
    score_timetable,
)

__all__ = [
    "BlockingCourseSet",
    "BlockingPair",
    "Conflict",
    "IncompleteSections",
    "ScoredTimetable",
    "SectionAlternatives",
    "TimetableSearchResult",
    "build_timetables",
    "find_conflicts",
    "find_incomplete_sections",
    "score_timetable",
    "sections_conflict",
    "suggest_alternative_sections",
]
