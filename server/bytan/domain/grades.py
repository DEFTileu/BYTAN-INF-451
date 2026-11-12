"""Letter grades to grade points on the 4.0 scale, and a credit-weighted GPA.

SDU's course list gives letter grades only, so this GPA is an estimate: every graded attempt counts
(a failed course and its retake both do), and pass/fail or in-progress marks do not.
"""

from collections.abc import Iterable

# shortcut: FX counted as 0 like F; confirm against SDU's grading rules when the official GPA is available.
POINTS = {"A": 4.0, "A-": 3.67, "B+": 3.33, "B": 3.0, "B-": 2.67, "C+": 2.33, "C": 2.0, "C-": 1.67,
          "D+": 1.33, "D": 1.0, "FX": 0.0, "F": 0.0}


def grade_point(grade: str | None) -> float | None:
    return POINTS.get((grade or "").strip().upper())


def gpa(rows: Iterable[tuple[str | None, int | None]]) -> float | None:
    """Credit-weighted mean of (grade, credits) pairs that have points and credits; None when none do."""
    total = weight = 0.0
    for grade, credits in rows:
        point = grade_point(grade)
        if point is None or not credits:
            continue
        total += point * credits
        weight += credits
    return round(total / weight, 2) if weight else None
