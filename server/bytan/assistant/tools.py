"""The assistant's 13 tools. Each calls the deterministic domain (bytan.domain) and returns a short
note, an optional chat card and a data payload for the LLM. Tools never write chat text: the agent
and the keyword router decide what to say."""

from __future__ import annotations

import inspect
import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, get_args, get_type_hints

from pydantic import TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from bytan.catalog import Catalog, Student
from bytan.db import Account
from bytan.domain.conflicts import find_conflicts
from bytan.domain.eligibility import check_course, check_selection as check_plan
from bytan.domain.recommend import recommend as recommend_for
from bytan.domain.timetable import build_variants
from bytan.schemas import (
    Card, Conflict, Course, CourseCheck, Preferences, Question, QuestionOption, Section, ToolName,
    ToolStatus, Variant,
)


@dataclass
class Ctx:
    """What one turn may read or write."""

    account: Account
    student: Student
    cat: Catalog
    db: Session
    chat: Any = None  # ChatRow; its latest variants feed detect_conflicts
    demo_data: bool | None = None
    demo_override: bool = False
    preferences_override: Preferences | None = None

    @property
    def uses_demo(self) -> bool:
        return self.account.source != "sdu" if self.demo_data is None else self.demo_data


@dataclass
class ToolResult:
    status: ToolStatus
    note: str
    card: Card | None = None
    data: dict[str, Any] = field(default_factory=dict)
    variants: list[Variant] | None = None
    question: Question | None = None


class ToolInputError(ValueError):
    """A bad argument the model can fix. Its message becomes the note."""


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    parameters: dict[str, Any]
    fn: Callable[..., ToolResult]
    needs_transcript: bool = False
    checks: dict[str, TypeAdapter] = field(default_factory=dict)

    def run(self, ctx: Ctx, **args: Any) -> ToolResult:
        if self.needs_transcript and not ctx.student.has_transcript:
            return ToolResult("insufficient_data", "insufficient data",
                              Card(kind="missing_data", data={"what": "transcript"}))
        try:
            inspect.signature(self.fn).bind(ctx, **args)
            for name, value in args.items():
                self.checks[name].validate_python(value, strict=True)  # the model may send "5" for 5
        except (TypeError, ValidationError):
            return ToolResult("error", "bad arguments")
        try:
            return self.fn(ctx, **args)
        except ToolInputError as error:
            return ToolResult("error", str(error))
        except ValueError:
            return ToolResult("error", "invalid input")


TOOLS: dict[str, Tool] = {}


def _schema(properties: dict[str, Any] | None = None, required: tuple[str, ...] = ()) -> dict[str, Any]:
    return {"type": "object", "properties": properties or {}, "required": list(required),
            "additionalProperties": False}


def tool(description: str, params: dict[str, Any], *, transcript: bool = False):
    def register(fn: Callable[..., ToolResult]) -> Callable[..., ToolResult]:
        checks = {k: TypeAdapter(v) for k, v in get_type_hints(fn).items() if k not in ("ctx", "return")}
        TOOLS[fn.__name__] = Tool(fn.__name__, description, params, fn, transcript, checks)
        return fn

    return register


def openai_tools() -> list[dict[str, Any]]:
    return [{"type": "function", "function": {"name": t.name, "description": t.description,
                                             "parameters": t.parameters}} for t in TOOLS.values()]


CODE = {"type": "string", "description": "Course code, e.g. INF451"}
SECTION_IDS = {"type": "array", "items": {"type": "string"}, "description": "Section ids, e.g. INF451-01N"}
DAY = {"type": "string", "enum": ["mon", "tue", "wed", "thu", "fri", "sat"]}


# ---------- helpers ----------

def _course(ctx: Ctx, code: str) -> Course:
    course = ctx.cat.get(code)
    if course is None:
        raise ToolInputError(f"I don't know a course called {code}")
    return course


def _sections(ctx: Ctx, section_ids: list[str]) -> list[Section]:
    if not section_ids:
        raise ToolInputError("no sections given")
    found = [ctx.cat.section(i) for i in section_ids]
    for wanted, section in zip(section_ids, found):
        if section is None:
            raise ToolInputError(f"unknown section {wanted}")
    return found


def _check(ctx: Ctx, course: Course) -> CourseCheck:
    return check_course(course, ctx.student, set(ctx.student.study_plan))


def _open_checks(ctx: Ctx, kind: str | None = None, *, include_planned: bool = False) -> list[CourseCheck]:
    """Not passed, not in progress, not in the study plan, and not known to be locked.
    Unknown prerequisites (eligible None) stay in the list; callers must label them."""
    s = ctx.student
    checks = []
    for c in ctx.cat.courses.values():
        if (c.code in s.passed or (c.code in s.study_plan and not include_planned) or c.code in s.in_progress
                or (kind is not None and c.kind != kind)):
            continue
        check = _check(ctx, c)
        if check.eligible is not False:
            checks.append(check)
    return checks


def _plan_courses(ctx: Ctx) -> list[Course]:
    return [c for code in ctx.student.study_plan if (c := ctx.cat.get(code))]


def _plan_card(ctx: Ctx, courses: list[Course]) -> Card:
    rows = [{"code": c.code, "title": c.title, "credits": c.credits, "kind": c.kind,
             "retake": c.code in ctx.student.failed} for c in courses]
    return Card(kind="plan", data={"courses": rows, "credits": sum(c.credits for c in courses),
                                   "credit_limit": ctx.student.credit_limit})


def _node(ctx: Ctx, code: str) -> dict[str, Any]:
    if code in ctx.student.passed:
        return {"code": code, "state": "passed", "grade": ctx.student.passed[code]}
    if code in ctx.student.study_plan:
        return {"code": code, "state": "planned"}
    return {"code": code, "state": "locked"}


def _chain(ctx: Ctx, course: Course) -> list[dict[str, Any]]:
    """Prerequisites of `course`, deepest first, then the course itself as locked."""
    order: list[str] = []
    seen: set[str] = set()

    def visit(code: str) -> None:
        if code in seen:
            return
        seen.add(code)
        requires = c.requires if (c := ctx.cat.get(code)) else []
        for req in requires:
            visit(req)
        order.append(code)

    for req in course.requires:
        visit(req)
    return [_node(ctx, code) for code in order] + [{"code": course.code, "state": "locked"}]


def _suggest(ctx: Ctx, section_ids: list[str], conflict: Conflict) -> dict[str, Any] | None:
    """Another open section of the same course and kind that clashes with nothing else chosen."""
    moving = ctx.cat.section(conflict.a)
    rest = [s for i in section_ids if i != conflict.a and (s := ctx.cat.section(i))]
    for alt in ctx.cat.sections.values():
        if (moving and alt.course_code == moving.course_code and alt.kind == moving.kind
                and alt.id != moving.id and alt.seats_left > 0
                and not any(alt.id in (c.a, c.b) for c in find_conflicts(rest + [alt]))):
            return {"section_id": alt.id, "label": f"{alt.course_code} {alt.kind} {alt.number}",
                    "seats_left": alt.seats_left}
    return None


def _conflict_card(ctx: Ctx, conflicts: list[Conflict], section_ids: list[str]) -> Card:
    data: dict[str, Any] = {"conflicts": [c.model_dump(mode="json") for c in conflicts]}
    suggestion = _suggest(ctx, section_ids, conflicts[0])
    if suggestion:
        data["suggestion"] = suggestion
    return Card(kind="conflict", data=data)


def _conflict_note(n: int) -> str:
    return f"{n} conflict" + ("" if n == 1 else "s")


def _prefs(ctx: Ctx) -> Preferences:
    if ctx.demo_override:
        return ctx.preferences_override or Preferences()
    return Preferences(**(ctx.account.preferences or {}))


def _latest_section_ids(ctx: Ctx) -> list[str]:
    if ctx.chat is not None and ctx.chat.variants:
        return list(ctx.chat.variants[0]["section_ids"])
    return []


def _first_open(ctx: Ctx, code: str) -> str | None:
    open_sections = [s for s in _course(ctx, code).sections if s.seats_left > 0]
    return open_sections[0].id if open_sections else None


# ---------- student and catalog (read) ----------

@tool("The student's program, year, credit limit and courses in their study plan.", _schema())
def get_student_context(ctx: Ctx) -> ToolResult:
    s = ctx.student
    courses = _plan_courses(ctx)
    return ToolResult("ok", f"{len(courses)} in your plan", _plan_card(ctx, courses), data={
        "program": s.program, "year": s.year, "credit_limit": s.credit_limit,
        "study_plan": s.study_plan, "planned_credits": sum(c.credits for c in courses),
        "passed_courses": len(s.passed),
        **({"plan_status": "demo_draft_not_registered", "scenario": "before an upcoming semester"}
           if ctx.uses_demo else {})})


@tool("Eligible courses: demo accounts include draft plan courses; SDU accounts exclude planned courses. "
      "`unknown` lists courses whose prerequisites SDU does not publish; check those in the SDU portal.",
      _schema(), transcript=True)
def get_available_courses(ctx: Ctx) -> ToolResult:
    checks = _open_checks(ctx, include_planned=ctx.uses_demo)
    codes = [c.code for c in checks if c.eligible is True]
    unknown = [c.code for c in checks if c.eligible is None]
    note = f"{len(codes)} eligible" + (f", {len(unknown)} prerequisites unknown" if unknown else "")
    return ToolResult("ok", note, data={"codes": codes, "unknown": unknown})


@tool("Catalog facts for one course: title, credits, ECTS, kind, curriculum semester and year, hours, "
      "prerequisites and sections.",
      _schema({"code": CODE}, ("code",)))
def get_course_details(ctx: Ctx, code: str) -> ToolResult:
    course = _course(ctx, code)
    facts = course.model_dump(mode="json", include={
        "code", "title", "credits", "ects", "kind", "semester", "year", "theory_hours", "practice_hours",
        "elective_group", "requires", "prerequisites_known", "requisites_text"})
    return ToolResult("ok", f"{course.code} · {course.credits} credits",
                      Card(kind="course", data=course.model_dump(mode="json")), data=facts)


@tool("Prerequisites of one course and whether the student passed, planned or lacks each.",
      _schema({"code": CODE}, ("code",)), transcript=True)
def get_prerequisites(ctx: Ctx, code: str) -> ToolResult:
    course = _course(ctx, code)
    rows = [_node(ctx, req) for req in course.requires]
    passed = sum(r["state"] == "passed" for r in rows)
    if not course.prerequisites_known:
        note = "not fully readable" if course.requisites_text else "not published by SDU"
    else:
        note = "no prerequisites" if not rows else f"{passed} of {len(rows)} passed"
    return ToolResult("ok", note, data={"code": course.code, "requires": rows,
                                        "known": course.prerequisites_known, "sdu_text": course.requisites_text})


@tool("Whether the student may take a course now, and which prerequisites are missing.",
      _schema({"code": CODE}, ("code",)), transcript=True)
def check_eligibility(ctx: Ctx, code: str) -> ToolResult:
    course = _course(ctx, code)
    check = _check(ctx, course)
    if check.eligible is None:
        note = "prerequisites unknown"
    elif check.eligible:
        note = "eligible"
    else:
        note = f"missing {', '.join(check.missing)}" if check.missing else "not eligible"
    return ToolResult("ok", note, Card(kind="course", data=course.model_dump(mode="json")),
                      data={"check": check.model_dump(mode="json")})


@tool("Explain why a course is locked: the prerequisite chain and what is passed or planned.",
      _schema({"code": CODE}, ("code",)), transcript=True)
def explain_locked_course(ctx: Ctx, code: str) -> ToolResult:
    course = _course(ctx, code)
    if course.code in ctx.student.passed:
        return ToolResult("ok", "already passed", data={"grade": ctx.student.passed[course.code]})
    check = _check(ctx, course)
    data = {"check": check.model_dump(mode="json")}
    if check.eligible is None:
        return ToolResult("ok", "prerequisites unknown", Card(kind="course", data=course.model_dump(mode="json")),
                          data=data)
    if course.code in ctx.student.in_progress:
        return ToolResult("ok", "taking it this semester", data=data)
    if check.eligible:
        return ToolResult("ok", "not locked", Card(kind="course", data=course.model_dump(mode="json")), data=data)
    note = f"needs {', '.join(check.missing)}" if check.missing else "not eligible"
    return ToolResult("ok", note, Card(kind="locked", data={"code": course.code, "chain": _chain(ctx, course)}),
                      data=data)


@tool("Elective courses the student is eligible for, not passed and not planned. "
      "`unknown` lists electives whose prerequisites SDU does not publish.",
      _schema(), transcript=True)
def get_recommendation_candidates(ctx: Ctx) -> ToolResult:
    checks = _open_checks(ctx, kind="elective")
    codes = [c.code for c in checks if c.eligible is True]
    unknown = [c.code for c in checks if c.eligible is None]
    return ToolResult("ok", f"{len(codes)} candidates", data={"codes": codes, "unknown": unknown})


@tool("Rank electives for the student with reasons. Up to `limit` items.",
      _schema({"limit": {"type": "integer", "minimum": 1, "maximum": 10}}), transcript=True)
def recommend_courses(ctx: Ctx, limit: int = 5) -> ToolResult:
    items = recommend_for(ctx.student, ctx.cat, limit)
    if not items:
        return ToolResult("ok", "no matches", data={"codes": []})
    data = {"items": [i.model_dump(mode="json") for i in items],
            "credit_limit": ctx.student.credit_limit}
    if not ctx.uses_demo:
        data["credits_after"] = sum(c.credits for c in _plan_courses(ctx)) + items[0].credits
    card = Card(kind="recommend", data=data)
    section_ids = [s for i in items if (s := _first_open(ctx, i.code))]
    return ToolResult("ok", f"{len(items)} suggestions", card,
                      data={"codes": [i.code for i in items], "section_ids": section_ids})


@tool("Check a set of section ids together: prerequisites, credit limit and timetable clashes.",
      _schema({"section_ids": SECTION_IDS}, ("section_ids",)), transcript=True)
def check_selection(ctx: Ctx, section_ids: list[str]) -> ToolResult:
    sections = _sections(ctx, section_ids)
    check = check_plan(section_ids, ctx.cat, ctx.student)
    if check.conflicts:
        card = _conflict_card(ctx, check.conflicts, section_ids)
        note = _conflict_note(len(check.conflicts))
    else:
        courses = list({s.course_code: ctx.cat.get(s.course_code) for s in sections}.values())
        card = _plan_card(ctx, courses)
        note = "no conflicts"
    if check.over_limit:
        note += ", over credit limit"
    return ToolResult("ok", note, card, data={"check": check.model_dump(mode="json")})


@tool("Find timetable clashes among sections. Defaults to the chat's latest built variant.",
      _schema({"section_ids": SECTION_IDS}))
def detect_conflicts(ctx: Ctx, section_ids: list[str] | None = None) -> ToolResult:
    ids = section_ids or _latest_section_ids(ctx)
    if not ids:
        raise ToolInputError("no timetable yet")
    conflicts = find_conflicts(_sections(ctx, ids))
    if not conflicts:
        return ToolResult("ok", "no conflicts", data={"conflicts": []})
    return ToolResult("ok", _conflict_note(len(conflicts)), _conflict_card(ctx, conflicts, ids),
                      data={"conflicts": [c.model_dump(mode="json") for c in conflicts]})


# ---------- timetable and preferences (write to the account's own data) ----------

@tool("Build up to three conflict-free timetable variants for the study plan or the given courses.",
      _schema({"course_codes": {"type": "array", "items": {"type": "string"}}}))
def build_timetable(ctx: Ctx, course_codes: list[str] | None = None) -> ToolResult:
    courses = [_course(ctx, code) for code in (course_codes or ctx.student.study_plan)]
    result = build_variants(courses, _prefs(ctx), limit=3)
    if not result.variants:
        return ToolResult("error", "no conflict-free timetable")
    note = f"{len(result.variants)} variants"
    if result.unplaced:
        note += f", {len(result.unplaced)} unplaced"
    summary = [{"id": v.id, "metrics": v.metrics.model_dump(mode="json"), "conflicts": len(v.conflicts)}
               for v in result.variants]
    card = Card(kind="variants", data={"variants": [v.model_dump(mode="json") for v in result.variants]})
    return ToolResult("ok", note, card, data={"variants": summary, "unplaced": result.unplaced},
                      variants=result.variants)


@tool("Save the student's timetable preferences: earliest class start (HH:MM) and days to keep free.",
      _schema({"earliest_start": {"type": "string", "description": "HH:MM, e.g. 10:30"},
               "free_days": {"type": "array", "items": DAY}}))
def update_preferences(ctx: Ctx, earliest_start: str | None = None, free_days: list[str] | None = None) -> ToolResult:
    if earliest_start is not None and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", earliest_start):
        raise ToolInputError("earliest_start must be HH:MM")
    current = _prefs(ctx).model_dump(mode="json")
    if earliest_start is not None:
        current["earliest_start"] = earliest_start
    if free_days is not None:
        current["free_days"] = free_days
    prefs = Preferences(**current)
    if ctx.demo_override:
        ctx.preferences_override = prefs
    else:
        ctx.account.preferences = prefs.model_dump(mode="json")
        ctx.db.commit()
    parts = []
    if prefs.earliest_start:
        parts.append(f"from {prefs.earliest_start}")
    if prefs.free_days:
        parts.append(f"free {', '.join(prefs.free_days)}")
    return ToolResult("ok", ", ".join(parts) or "cleared",
                      Card(kind="preferences", data=prefs.model_dump(mode="json")))


@tool("Ask the student one question with options, for example which timetable to save.",
      _schema({"title": {"type": "string"},
               "options": {"type": "array", "items": {"type": "object", "properties": {
                   "id": {"type": "string"}, "label": {"type": "string"}, "meta": {"type": "string"}},
                   "required": ["id", "label"]}},
               "multi": {"type": "boolean"}}, ("title", "options")))
def ask_question(ctx: Ctx, title: str, options: list[dict[str, Any]], multi: bool = False) -> ToolResult:
    question = Question(id=uuid.uuid4().hex[:8], title=title,
                        options=[QuestionOption(**o) for o in options], multi=multi)
    return ToolResult("ok", "asked", question=question)


TOOL_NAMES: frozenset[str] = frozenset(get_args(ToolName))
assert set(TOOLS) == TOOL_NAMES, set(TOOLS) ^ TOOL_NAMES
