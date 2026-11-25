"""Which semester the student is planning, and what that semester asks of them (spec §4.1-4.2, §6.1).

Pure: the date comes in as a parameter, never from the clock.
"""

from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from bytan.schemas import CurriculumRow, Season, Term, TermList


def _final(row: CurriculumRow) -> bool:
    """A result that closes the row. 'IP' is not one."""
    return bool(row.grade) and not row.in_progress and row.grade.strip().upper() != "IP"


def is_open_row(row: CurriculumRow) -> bool:
    """No result and not in progress: the row still has to be taken. The adapter filters open slots with this too."""
    return not _final(row) and not row.in_progress


def normalize_slot_rows(rows: list[CurriculumRow], courses: dict | None = None) -> list[CurriculumRow]:
    """A slot row that has a result or is 'IP' and names its course (`selected_code`) counts as that course:
    for passed, failed, in progress, registered and provisional alike. Its own title and credits come from the
    course data. Data sources keep emitting such rows as slots; this is the one place that reads them."""
    out = []
    for r in rows:
        if not (r.is_slot and r.selected_code and (r.in_progress or r.grade)):
            out.append(r)
            continue
        course = (courses or {}).get(r.selected_code)
        out.append(r.model_copy(update={
            "code": r.selected_code, "is_slot": False, "slot_group": None, "selected_code": None,
            "title": course.title if course else r.title, "credits": course.credits if course else r.credits}))
    return out


def _semester_in_progress(rows: list[CurriculumRow]) -> int | None:
    """The semester with the most 'IP' rows, the earlier one on a tie; None when nothing is 'IP'. A retake or a late
    course does not count: an 'IP' row of a course that also has a final row, or one in a semester the student is
    past, meaning at least half its rows are graded, or the next semester has over half graded and nothing 'IP'."""
    finished = {r.code for r in rows if _final(r) and not r.is_slot}
    graded = Counter(r.semester for r in rows if _final(r))
    size = Counter(r.semester for r in rows)
    ip = Counter(r.semester for r in rows if r.in_progress)

    def past(s: int) -> bool:
        return 2 * graded[s] >= size[s] or (2 * graded[s + 1] > size[s + 1] and not ip[s + 1])

    count = Counter(r.semester for r in rows if r.in_progress and r.code not in finished and not past(r.semester))
    return max(count, key=lambda s: (count[s], -s), default=None)


def last_final_semester(rows: list[CurriculumRow]) -> int:
    """The last semester with a final grade before the one in progress; otherwise the last with a graded majority.
    Grades include F, exclude 'IP', and do not close a semester in or after the one in progress."""
    now = _semester_in_progress(rows)
    if now is not None:
        return max((r.semester for r in rows if _final(r) and r.semester < now), default=0)
    graded = Counter(r.semester for r in rows if _final(r))
    size = Counter(r.semester for r in rows)
    ip = Counter(r.semester for r in rows if r.in_progress)
    # A half-graded semester whose 'IP' rows _semester_in_progress set aside as late courses is closed as well;
    # otherwise the student would fall back into the semester they are finishing.
    return max((s for s in size if 2 * graded[s] > size[s] or (ip[s] and 2 * graded[s] >= size[s])), default=0)


def window_semesters(rows: list[CurriculumRow]) -> list[int]:
    last = last_final_semester(rows)
    return sorted({r.semester for r in rows if r.choosable and r.semester > last})


def next_semester(rows: list[CurriculumRow]) -> int:
    """The semester after the one in progress; with nothing in progress, the one after `last_final_semester`."""
    now = _semester_in_progress(rows)
    return now + 1 if now else last_final_semester(rows) + 1


def year_of_study(rows: list[CurriculumRow]) -> int:
    """The student's year: that of the semester in progress, or of the next semester when nothing is in progress."""
    return math.ceil((_semester_in_progress(rows) or next_semester(rows)) / 2)


def default_semester(rows: list[CurriculumRow]) -> int:
    """The first rule that applies (spec §4.1, decided 2026-11-17):
    1. `next`, if one of its rows is choosable;
    2. else the earliest window semester;
    3. else `next`, as a preview."""
    nxt = next_semester(rows)
    if any(r.semester == nxt and r.choosable for r in rows):
        return nxt
    window = window_semesters(rows)
    return window[0] if window else nxt


def season_of(semester: int) -> Season:
    return "fall" if semester % 2 else "spring"


def _default_year(season: Season, today: date) -> int:
    """Nearest current or future start of the season: fall starts in September, spring in January."""
    if season == "fall":
        return today.year
    return today.year if today.month <= 5 else today.year + 1


def _year(semester: int, default: int, today: date) -> int:
    # Half-year index: spring Y = 2Y, fall Y = 2Y + 1. One semester step is one half year.
    base_season = season_of(default)
    base = 2 * _default_year(base_season, today) + (1 if base_season == "fall" else 0)
    index = base + (semester - default)
    return (index - 1) // 2 if index % 2 else index // 2


def term_id(semester: int) -> str:
    return f"s{semester}"


def make_term(semester: int, rows: list[CurriculumRow], today: date, source: Literal["sdu", "demo"],
              default: int | None = None) -> Term:
    default = default_semester(rows) if default is None else default
    season, year = season_of(semester), _year(semester, default, today)
    live = any(r.semester == semester and r.choosable for r in rows)
    return Term(
        term_id=term_id(semester), semester=semester, season=season, year=year,
        label=f"{'Fall' if season == 'fall' else 'Spring'} {year} · Semester {semester}",
        year_of_study=math.ceil(semester / 2), mode="live" if live else "preview", source=source,
        is_default=semester == default, in_window=semester in window_semesters(rows),
    )


def list_terms(rows: list[CurriculumRow], today: date, source: Literal["sdu", "demo"]) -> TermList:
    """The window's semesters, the default one and the one after it."""
    default = default_semester(rows)
    last_in_plan = max((r.semester for r in rows), default=default)
    wanted = set(window_semesters(rows)) | {default}
    if default + 1 <= max(last_in_plan, default):
        wanted.add(default + 1)
    terms = [make_term(s, rows, today, source, default) for s in sorted(wanted)]
    return TermList(terms=terms, default_term_id=term_id(default))


@dataclass
class TermRequirements:
    """The rows of the curriculum sorted by what they mean for semester T (§4.2)."""

    semester: int
    mandatory: list[CurriculumRow] = field(default_factory=list)
    registered: list[CurriculumRow] = field(default_factory=list)
    slots: list[CurriculumRow] = field(default_factory=list)
    electives: list[CurriculumRow] = field(default_factory=list)
    retakes: list[CurriculumRow] = field(default_factory=list)
    debts: list[CurriculumRow] = field(default_factory=list)
    earlier: list[CurriculumRow] = field(default_factory=list)
    ahead: list[CurriculumRow] = field(default_factory=list)

    def candidate_kind(self, code: str) -> str | None:
        for kind in ("retakes", "debts", "earlier", "ahead", "electives"):
            if any(r.code == code for r in getattr(self, kind)):
                return kind
        return None


def failed_codes(rows: list[CurriculumRow], transcript: list[dict] | None = None) -> set[str]:
    """Courses with a failing result and no later pass. The transcript, when given, adds attempts the rows hide."""
    attempts = [(r.code, r.passed, _final(r)) for r in rows]
    attempts += [(t["code"], bool(t.get("passed")), (t.get("grade") or "").upper() not in ("", "IP"))
                 for t in transcript or []]
    passed = {code for code, ok, _ in attempts if ok}
    return {code for code, ok, final in attempts if final and not ok and code not in passed}


def requirements(rows: list[CurriculumRow], semester: int, transcript: list[dict] | None = None) -> TermRequirements:
    last = last_final_semester(rows)
    req = TermRequirements(semester=semester)
    # A failed course the student is taking again right now is neither a retake candidate nor a debt.
    taking = {r.code for r in rows if r.in_progress}
    failed = failed_codes(rows, transcript) - taking
    seen_retakes: set[str] = set()
    for r in rows:
        if r.code in taking and _final(r):
            continue
        if r.code in failed and _final(r):
            if r.code not in seen_retakes:
                seen_retakes.add(r.code)
                req.retakes.append(r)
            continue
        if r.semester == semester:
            if r.in_progress:
                req.registered.append(r)
            elif not is_open_row(r):
                continue
            elif r.is_slot:
                req.slots.append(r)
            elif r.kind == "mandatory":
                req.mandatory.append(r)
            else:
                req.electives.append(r)
        elif not is_open_row(r):
            continue
        elif r.semester <= last:
            req.debts.append(r)
        elif r.semester < semester:
            req.earlier.append(r)
        elif r.semester > semester and r.choosable:
            req.ahead.append(r)
    return req
