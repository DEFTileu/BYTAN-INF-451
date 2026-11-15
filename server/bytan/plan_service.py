"""The plan service: one entry point for the REST routes and the assistant's tools (spec §7.2).

`context_from` is the bridge from a curriculum data source to the pure domain.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Protocol

from bytan.catalog import Student
from bytan.domain.plan import PlanContext
from bytan.domain.term import make_term, requirements
from bytan.schemas import Course, CurriculumRow, ElectiveOption


class CurriculumData(Protocol):
    """What a curriculum data source hands the planner (the SDU adapter and the demo both build it). Declared
    here by shape, so this module does not depend on which branch brings the concrete dataclass."""

    program: str
    rows: list[CurriculumRow]
    courses: dict[str, Course]
    # Keyed (curriculum semester, slot key within that semester); None means the options could not be loaded.
    elective_options: dict[tuple[int, str], list[ElectiveOption] | None]
    seats_checked_at: datetime | None
    today: date | None


def semester_of(term_id: str) -> int:
    match = re.fullmatch(r"s(\d{1,2})", term_id or "")
    if not match or not 1 <= int(match.group(1)) <= 12:
        raise ValueError(f"'{term_id}' is not a term id (expected s1..s12)")
    return int(match.group(1))


def student_from(data: CurriculumData, account) -> Student:
    """The Student the rules need, built from the curriculum rows: a transcript of results (passed or failed;
    'IP' is not a result) and the codes taken right now."""
    transcript = [{"code": r.code, "grade": r.grade, "passed": r.passed}
                  for r in data.rows if r.grade and not r.in_progress and r.grade.strip().upper() != "IP"]
    return Student(program=data.program or account.program, year=account.year, credit_limit=account.credit_limit,
                   transcript=transcript, in_progress=sorted({r.code for r in data.rows if r.in_progress}))


def context_from(data: CurriculumData, account, term_id: str) -> PlanContext:
    """The domain context of one term: its Term (mode is per term), the requirements of that semester, the
    student and the data the plan is read against. `account` supplies the credit guide and the program."""
    semester = semester_of(term_id)
    today = data.today or date.today()
    student = student_from(data, account)
    term = make_term(semester, data.rows, today, "sdu" if getattr(account, "source", "") == "sdu" else "demo")
    return PlanContext(
        term=term, req=requirements(data.rows, semester, student.transcript), rows=data.rows, courses=data.courses,
        student=student, credit_limit=account.credit_limit, elective_options=data.elective_options,
        seats_checked_at=data.seats_checked_at,
    )
