"""Parses a raw SDU transcript/study-plan export into normalized ``Course``/``Student`` data.

The raw shape here is confirmed against a real export from the developer's own account, saved
to ``fixtures/local/transcript-raw.json`` (gitignored — never committed; see BYTAN-16 Jira
comments). The portal's transcript view is a JSON REST API behind a session cookie, not HTML:

    {
      "total": 50, "passed": 34, "not_passed": 16,
      "courses": [
        {
          "id": 1, "semester": 1, "course_code": "CSS 105", "course_name": "...",
          "credits": 3, "ects": 5, "grade": "A-", "passed": true,
          "course_type": "mandatory", "elective_group": null,
          "sections_action": null, "elective_action": null
        },
        ...
      ]
    }

Field mapping onto ``app.domain.models``:

* ``course_code`` carries a space (``"CSS 105"``); ours never does (``"INF271"``) — stripped
  by :func:`normalize_course_code`.
* ``course_type`` (``"mandatory"`` / ``"elective"``) matches :class:`app.domain.models.CourseKind`
  exactly.
* ``grade`` + ``passed`` map directly onto :class:`app.domain.models.CompletedCourse`.

Known, deliberate limitations (do not silently work around these — they are documented gaps,
not bugs):

* ``ects`` has no home in ``app.domain.models`` (only ``credits`` is modelled) and is dropped.
* ``semester`` (which term a course was taken in) is not modelled either and is dropped. If a
  future story needs term ordering, that is a schema change to make deliberately, not something
  for this adapter to invent a field for.
* A row's ``course_code`` is sometimes a placeholder for an elective slot the student has not
  chosen yet — e.g. ``"INF 3XX"``, ``"XXX XXX"``. Such a row names no actual course, so it
  cannot become a :class:`~app.domain.models.Course` or a study-plan entry; see
  :func:`_has_concrete_code`. This is not data loss — there is nothing concrete yet to keep.
"""

from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Sequence, Tuple

from app.domain.models import CompletedCourse, Course, CourseKind, Student

# A concrete code is letters followed by digits only, once the space is stripped — e.g.
# "CSS105", "INF271". A placeholder keeps a literal "X" somewhere in the numeric part —
# e.g. "INF3XX", "XXXXXX" — and therefore does not match.
_CONCRETE_CODE = re.compile(r"^[A-Za-z]+[0-9]+$")


def normalize_course_code(raw_code: str) -> str:
    """``"CSS 105"`` -> ``"CSS105"``. The portal's codes carry a space; ours never do."""
    return raw_code.replace(" ", "")


def _has_concrete_code(normalized_code: str) -> bool:
    """False for an unresolved elective placeholder such as ``"XXXXXX"`` or ``"INF3XX"``."""
    return bool(_CONCRETE_CODE.match(normalized_code))


def parse_courses(raw_rows: Iterable[Dict[str, Any]]) -> List[Course]:
    """Build catalog ``Course`` entries out of the rows the transcript happens to mention.

    This only ever produces courses the student has actually encountered (taken, or currently
    offered to them) — it is not a full course catalog export. See ``app/repositories/sdu/
    sections.py`` for why the full catalog is out of scope for BYTAN-16.

    Placeholder rows are skipped (see module docstring). When the same code appears more than
    once — the transcript can repeat a code across a retake — the first occurrence's title,
    credits and kind win; later occurrences are assumed identical.
    """
    seen: Dict[str, Course] = {}
    for row in raw_rows:
        code = normalize_course_code(row["course_code"])
        if not _has_concrete_code(code):
            continue
        if code in seen:
            continue
        seen[code] = Course(
            code=code,
            title=row["course_name"],
            credits=int(row["credits"]),
            kind=CourseKind(row["course_type"]),
        )
    return list(seen.values())


def parse_completed(raw_rows: Iterable[Dict[str, Any]]) -> List[CompletedCourse]:
    """Rows the student has already attempted — anything the portal reports a grade for.

    ``"IP"`` ("in progress") is itself a grade value the portal returns, paired with
    ``passed=false``; it is included here as an attempt record, the same as a failed final
    grade — ``Student.attempted_codes`` needs to see it either way. Only rows with
    ``grade is None`` (never attempted) are excluded. A placeholder-coded row is skipped: an
    unresolved elective slot is never itself graded, but this guards against a malformed
    export rather than a case the real data exhibits.
    """
    completed: List[CompletedCourse] = []
    for row in raw_rows:
        if row.get("grade") is None:
            continue
        code = normalize_course_code(row["course_code"])
        if not _has_concrete_code(code):
            continue
        completed.append(
            CompletedCourse(
                code=code,
                grade=row["grade"],
                passed=bool(row.get("passed", False)),
            )
        )
    return completed


def parse_study_plan(raw_rows: Iterable[Dict[str, Any]]) -> List[str]:
    """Course codes the student can act on in the current registration cycle.

    A row with no grade yet is either a future-semester course the portal has not opened
    registration for (neither action field is populated), or one the portal currently exposes
    a registration action for: ``sections_action`` for a concrete course, ``elective_action``
    for an elective group the student has not chosen a course within yet. Only the former kind
    — a concrete course the portal is currently letting the student register a section for —
    is a real, schedulable study-plan entry; an elective group's row carries a placeholder code
    that names no actual course, so it is excluded (see ``_has_concrete_code``).

    This interpretation of "study plan" (BYTAN-16 Jira comment, 2026-09-22) is a derived
    reading, not a criterion stated verbatim in the issue — the issue does not define the
    transcript-to-study-plan mapping beyond "the student's own transcript". It was the most
    defensible option available in the actual export: it is exactly the set of courses the
    portal itself currently lets the student act on.
    """
    plan: List[str] = []
    for row in raw_rows:
        if row.get("grade") is not None:
            continue
        if row.get("sections_action") is None and row.get("elective_action") is None:
            continue
        code = normalize_course_code(row["course_code"])
        if not _has_concrete_code(code):
            continue
        plan.append(code)
    return plan


def build_student(
    raw_rows: Iterable[Dict[str, Any]],
    *,
    student_id: str,
    program: str,
    year: int,
    credit_limit: int,
    interests: Sequence[str] = (),
) -> Student:
    """Assemble the normalized ``Student`` for one transcript export.

    ``student_id`` must already be an anonymized handle — see
    ``app.repositories.sdu.anonymize.anonymize_student_id``. ``program``, ``year`` and
    ``credit_limit`` are not present anywhere in the transcript payload (there was no raw
    sample of a profile/enrolment endpoint to source them from — see the sections.py module
    docstring for the same kind of gap) and must be supplied by the caller.
    """
    rows = list(raw_rows)
    return Student(
        id=student_id,
        program=program,
        year=year,
        credit_limit=credit_limit,
        completed=tuple(parse_completed(rows)),
        study_plan=tuple(parse_study_plan(rows)),
        interests=tuple(interests),
    )


def parse_transcript(
    raw: Dict[str, Any],
    *,
    student_id: str,
    program: str,
    year: int,
    credit_limit: int,
    interests: Sequence[str] = (),
) -> Tuple[List[Course], Student]:
    """Parse a full raw transcript payload (the ``{"courses": [...]}`` shape) in one call."""
    raw_rows = raw["courses"]
    courses = parse_courses(raw_rows)
    student = build_student(
        raw_rows,
        student_id=student_id,
        program=program,
        year=year,
        credit_limit=credit_limit,
        interests=interests,
    )
    return courses, student
