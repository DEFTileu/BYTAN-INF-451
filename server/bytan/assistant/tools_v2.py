"""The 14 tools of assistant v2 (spec §8.3), typed over `PlanService`.

Each tool takes a validated input model and returns a `ToolOut`; `run_tool` wraps that in the
`{status, note, data}` envelope the model reads. Tools never write chat text for the student: they record
what happened as `TurnState.sentences` (in the student's language) and `TurnState.actions` (for history).
"""

from __future__ import annotations

import json
import logging
import math
from typing import Annotated, Any, Callable, Literal, Optional

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, ValidationError, model_validator

from bytan.assistant import questions, templates
from bytan.assistant.contract import Purpose, SourceCard
from bytan.assistant.facts import STATUS_VERDICT, check
from bytan.assistant.runtime import Call, Candidate, ToolOut, TurnState
from bytan.assistant.templates import join, t
from bytan.domain.electives import tags_for
from bytan.domain.eligibility import check_course
from bytan.domain.grades import gpa
from bytan.domain.plan import plan_slots
from bytan.domain.term import last_final_semester, next_semester
from bytan.plan_service import PlanError, describe_op
from bytan.schemas import (
    AddOp, ChooseElectiveOp, ClearElectiveOp, FreeDayPref, InterestTag, OpResult, PinOp, PlanOp, PlanOpsResult,
    PlanView, RemoveOp, RestoreOp, SetPreferencesOp, SkipSlotOp, TimeInput, UnpinOp, Weekday,
)

log = logging.getLogger(__name__)
VERDICT_OF_STATUS = {**STATUS_VERDICT, "passed": "neutral", "in_progress": "neutral", "no_data": "neutral"}

def _norm(value: Any) -> Any:
    return value.strip().upper() if isinstance(value, str) else value


# The pattern is checked on what the model wrote, so normalise first: " inf271 " is INF271.
Code = Annotated[str, BeforeValidator(_norm), StringConstraints(pattern=r"^[A-Z]{2,4}\d{3}[A-Z]?$")]
SlotKey = Annotated[str, BeforeValidator(_norm), StringConstraints(pattern=r"^[A-Z0-9]{3,10}(?:[#@]\d{1,2})?$")]
SectionId = Annotated[str, BeforeValidator(_norm), StringConstraints(pattern=r"^[A-Z]{2,4}\d{3}-\d{2}[NPL]$")]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- inputs ----------

class Nothing(Strict):
    pass


class FindCoursesIn(Strict):
    query: str = Field(min_length=2, max_length=80, description="Part of a course code or title, English as in the data")
    scope: Literal["plan", "semester", "curriculum", "all"] = Field(
        default="all", description="plan: the current plan; semester: this semester's requirements and slot options; "
                                   "curriculum: the whole study plan; all: everything")


class CourseIn(Strict):
    code: Code


class SlotIn(Strict):
    slot: SlotKey = Field(description="A slot key from <state>, e.g. INF3XX")


class ElectivePick(Strict):
    slot: SlotKey
    code: Code


class EditPlanIn(Strict):
    add: list[Code] = Field(default_factory=list, max_length=6, description="Courses to add (retake, debt, ahead)")
    remove: list[Code] = Field(default_factory=list, max_length=6)
    restore: list[Code] = Field(default_factory=list, max_length=6, description="Courses removed earlier")
    electives: list[ElectivePick] = Field(default_factory=list, max_length=4, description="Fill a slot with a course")
    clear_electives: list[SlotKey] = Field(default_factory=list, max_length=4)
    skip_slots: list[SlotKey] = Field(default_factory=list, max_length=4, description="Leave a slot empty on purpose")
    pin: list[SectionId] = Field(default_factory=list, max_length=4)
    unpin: list[SectionId] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def _something(self) -> "EditPlanIn":
        if not any(getattr(self, name) for name in type(self).model_fields):
            raise ValueError("give at least one of add, remove, restore, electives, clear_electives, skip_slots, pin, unpin")
        return self


class DayPrefIn(Strict):
    day: Weekday
    hard: bool = Field(default=False, description="true for 'no classes on', false for 'preferably'")


class TimePrefIn(Strict):
    time: str = Field(max_length=8, description="HH:MM; '10' and '10.30' are read too")
    hard: bool = False


class SetPreferencesIn(Strict):
    free_days: Optional[list[DayPrefIn]] = Field(default=None, max_length=6, description="Replaces the free days")
    earliest_start: Optional[TimePrefIn] = None
    latest_end: Optional[TimePrefIn] = None
    minimize_gaps: Optional[bool] = None
    avoid_instructors: Optional[list[str]] = Field(default=None, max_length=5)
    prefer_instructors: Optional[list[str]] = Field(default=None, max_length=5)
    interests: Optional[list[InterestTag]] = Field(default=None, max_length=6)
    clear: list[Literal["free_days", "earliest_start", "latest_end", "avoid_instructors", "prefer_instructors",
                        "interests"]] = Field(default_factory=list, description="Wishes to drop")

    @model_validator(mode="after")
    def _something(self) -> "SetPreferencesIn":
        if not any(getattr(self, name) not in (None, []) for name in type(self).model_fields):
            raise ValueError("give at least one wish, or clear")
        return self


class AlternativeIn(Strict):
    alternative_id: str = Field(min_length=1, max_length=4, description="A, B or C from get_alternatives")


class OptionIn(Strict):
    label: str = Field(min_length=1, max_length=60)


class AskQuestionIn(Strict):
    purpose: Purpose
    ref: Optional[str] = Field(default=None, max_length=60, description="choose_elective: the slot; pick_section: "
                                                                       "'INF351:practice'; confirm: the confirm_id")
    title: str = Field(min_length=1, max_length=160, description="The question, in the student's language")
    options: Optional[list[OptionIn]] = Field(default=None, max_length=4, description="Only for clarify")


class ShowIn(Strict):
    kind: Literal["course", "sections", "electives", "record", "alternatives", "checklist", "issues"]
    ref: Optional[str] = Field(default=None, max_length=20, description="Course code or slot, for course, sections, electives")


# ---------- the registry ----------

class Tool:
    def __init__(self, name: str, description: str, model: type[BaseModel], fn: Callable[[TurnState, Any], ToolOut]):
        self.name, self.description, self.model, self.fn = name, description, model, fn

    def schema(self) -> dict[str, Any]:
        return {"type": "function", "function": {"name": self.name, "description": self.description,
                                                 "parameters": _inline(self.model.model_json_schema())}}


TOOLS: dict[str, Tool] = {}


def tool(model: type[BaseModel], description: str):
    def register(fn: Callable[[TurnState, Any], ToolOut]):
        TOOLS[fn.__name__] = Tool(fn.__name__, description, model, fn)
        return fn

    return register


def openai_tools() -> list[dict[str, Any]]:
    return [x.schema() for x in TOOLS.values()]


def _inline(schema: dict[str, Any]) -> dict[str, Any]:
    """The provider wants one flat JSON schema: resolve $defs, drop titles, and read "X or null" as an optional X
    (every optional field is simply left out of `required`)."""
    defs = schema.pop("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            if "$ref" in node:
                return walk(defs[node["$ref"].rsplit("/", 1)[-1]])
            options = node.get("anyOf")
            if options and len(options) == 2 and {"type": "null"} in options:
                rest = {k: v for k, v in node.items() if k != "anyOf"}
                return walk({**next(o for o in options if o != {"type": "null"}), **rest})
            return {k: walk(v) for k, v in node.items() if k not in ("title", "default")}
        if isinstance(node, list):
            return [walk(v) for v in node]
        return node

    return walk(schema)


class StaleVersion(Exception):
    def __init__(self, view: PlanView):
        self.view = view


def _error(note: str, status: str = "validation_error") -> ToolOut:
    return ToolOut(status=status, note=note)


def run_tool(ts: TurnState, name: str, raw: str | dict[str, Any]) -> ToolOut:
    """Validate the arguments, run the tool, never raise. Bad arguments and refusals come back as
    `validation_error` with a hint, so the model can correct itself."""
    entry = TOOLS.get(name)
    if entry is None:
        return _error(f"unknown tool {name}; the tools are {', '.join(TOOLS)}")
    try:
        args = entry.model.model_validate_json(raw or "{}") if isinstance(raw, str) else entry.model.model_validate(raw)
    except ValidationError as error:
        problems = "; ".join(f"{'.'.join(str(p) for p in e['loc']) or 'arguments'}: {e['msg']}" for e in error.errors()[:3])
        return _error(f"invalid arguments ({problems}). Expected {_hint(entry.model)}")
    try:
        return entry.fn(ts, args)
    except StaleVersion as stale:
        ts.set_view(stale.view)
        return ToolOut(status="validation_error", view=stale.view,
                       note=f"The student changed the plan meanwhile (it is now version {stale.view.version}); nothing "
                            "was applied. The current plan is in `data`; decide again from it.",
                       data={"plan": _plan_data(stale.view)})
    except questions.QuestionError as error:
        return _error(str(error))
    except PlanError as error:
        return _error(error.message, "system_error" if error.status >= 500 else "validation_error")
    except Exception:  # a bug must not end the turn: the model hears "system_error" and the log has the trace
        log.exception("tool %s failed", name)
        return _error("the tool failed; tell the student it could not be done now", "system_error")


def _hint(model: type[BaseModel]) -> str:
    return json.dumps({k: (v.description or str(v.annotation)).split(".")[0][:40] for k, v in model.model_fields.items()},
                      ensure_ascii=False)


def envelope(out: ToolOut) -> dict[str, Any]:
    return {"status": out.status, "note": out.note, "data": out.data}


# ---------- shared helpers ----------

def _versioned(ts: TurnState, call: Callable[[int | None], Any]) -> Any:
    """Run `call(expected_version)` against the version this turn last saw (§7.5). A conflict means the student
    changed the plan: the turn is told (StaleVersion), nothing is overwritten. One exception: a plan whose only
    news is its version number. Opening a plan with a registered course whose section is unknown bumps the
    version on every read (a PlanService gap), so such a conflict is retried on the newest plan."""
    try:
        return call(ts.version)
    except PlanError as error:
        if error.error != "version_conflict" or error.view is None:
            raise
        if ts.view is None or ts.view.model_dump(exclude={"version"}) != error.view.model_dump(exclude={"version"}):
            raise StaleVersion(error.view) from error
        return call(None)


def _apply(ts: TurnState, ops: list[PlanOp]) -> PlanOpsResult:
    result = _versioned(ts, lambda version: ts.service.apply(ts.term_id, ops, "assistant", version, ts.turn_id))
    ts.set_view(result.view)
    return result


def timetable_summary(view: PlanView, changed: int | None = None) -> dict[str, Any] | None:
    tt = view.timetable
    if tt is None:
        return None
    conflicts = sum(1 for i in view.issues if i.code == "timetable_conflict")
    out: dict[str, Any] = {"complete": not view.unplaced, "sections": len(tt.section_ids), "conflicts": conflicts,
                           "gaps": tt.metrics.gaps, "days": tt.metrics.days,
                           "earliest_start": tt.metrics.earliest_start, "latest_end": tt.metrics.latest_end,
                           "pinned": view.pins}
    if view.unplaced:
        out["unplaced"] = [{"code": u.code, "reason": u.reason, "filters": u.filters,
                            "conflicts_with": u.conflicts_with} for u in view.unplaced]
    if changed is not None:
        out["changed_sections"] = changed
    return out


def _plan_data(view: PlanView) -> dict[str, Any]:
    return {"version": view.version, "credits": view.credits, "credit_limit": view.credit_limit, "stage": view.stage,
            "courses": [{"code": c.code, "status": c.status} for c in view.courses],
            "slots": [{"slot": s.code, "choice": s.choice, "skipped": s.skipped} for s in view.slots],
            "issues": _issues(view), "timetable": timetable_summary(view), "next": view.next_actions}


def _issues(view: PlanView) -> list[dict[str, Any]]:
    return [{"code": i.code, "severity": i.severity, "ref": i.ref} for i in view.issues if i.severity != "info"]


def _remember_refs(ts: TurnState, results: list[OpResult]) -> None:
    """Name what the operations were about, so the answer may mention it; a refused course keeps its verdict."""
    courses = ts.data().courses
    for r in results:
        ts.facts.name(r.ref, "ops")
        if r.status == "rejected" and r.reason == "not_eligible" and r.ref in courses:
            missing = [(c, courses[c].title if c in courses else "") for c in r.params.get("codes", "").split(",") if c]
            c = courses[r.ref]
            ts.facts.course(r.ref, f"c{len(ts.calls) + 1}", title=c.title, credits=c.credits, verdict="locked",
                            missing=missing or None)
        for code in r.params.get("codes", "").split(","):
            if code:
                ts.facts.name(code, "ops")


def _item(op: PlanOp | None, r: OpResult) -> dict[str, Any]:
    item = {"op": r.op, "ref": r.ref, "status": r.status}
    if op is not None and getattr(op, "code", None) and op.code != r.ref:
        item["code"] = op.code
    if r.reason:
        item["reason"] = r.reason
    if r.params:
        item["params"] = r.params
    if r.message and r.status != "applied":
        item["message"] = r.message
    if r.confirm_id:
        item["confirm_id"] = r.confirm_id
    return item


def _record(ts: TurnState, ops: list[PlanOp], results: list[OpResult], changed: int | None) -> list[str]:
    """Write down what the operations did: sentences for the summary, a line for history, codes for the log."""
    confirms = []
    for op, r in zip(ops, results, strict=True):
        ts.ops_log.append(f"{r.op}:{r.ref}:{r.status}")
        if r.status == "applied":
            ts.say(templates.render_op(ts.lang, op, r), _action(op))
        elif r.status in ("rejected", "unchanged"):
            ts.say(templates.render_op(ts.lang, op, r))
        elif r.status == "needs_confirmation" and r.confirm_id:
            confirms.append(r.confirm_id)
            ts.actions.append(f"asked to confirm {r.confirm_id}")
    if changed:
        ts.actions.append(f"timetable: {changed} change{'s' if changed > 1 else ''}")
    return confirms


def _action(op: PlanOp) -> str:
    if op.op != "set_preferences":
        return describe_op(op)
    parts = []
    for f in op.free_days or []:
        parts.append(f"{f.day} free ({'hard' if f.hard else 'soft'})")
    for key, pref in (("start >=", op.earliest_start), ("end <=", op.latest_end)):
        if pref:
            parts.append(f"{key} {pref.time} ({'hard' if pref.hard else 'soft'})")
    if op.minimize_gaps is not None:
        parts.append("minimize gaps" if op.minimize_gaps else "gaps do not matter")
    if op.avoid_instructors:
        parts.append("avoid " + ", ".join(op.avoid_instructors))
    if op.prefer_instructors:
        parts.append("prefer " + ", ".join(op.prefer_instructors))
    if op.interests:
        parts.append("interests " + ",".join(op.interests))
    if op.clear:
        parts.append("cleared " + ",".join(op.clear))
    return "; ".join(parts) or "preferences"


def _ask_confirm(ts: TurnState, ref: str) -> None:
    ts.pending.add(ref)
    ts.ask(questions.build(ts, "confirm", ref), priority=2)


def _changed(result: PlanOpsResult) -> int:
    return len(set(result.diff.sections_added) | set(result.diff.sections_removed))


def _verdict(ts: TurnState, view: PlanView, code: str):
    """(status, reason, reason_code, params, missing) of a course, from the plan view or the rules."""
    pc = next((c for c in view.courses if c.code == code), None)
    if pc:
        return pc.status, pc.reason, pc.reason_code, pc.params, pc.missing
    ctx = ts.ctx()
    course = ctx.courses.get(code)
    if course is None:
        return "no_data", "No course data", "no_course_data", {}, []
    provisional = {r.code for r in ctx.rows if r.in_progress and r.semester < ctx.term.semester}
    check = check_course(course, ctx.student, {c.code for c in view.courses} | {code}, provisional)
    status = ("passed" if check.reason_code == "already_passed" else "in_progress" if check.reason_code == "in_progress"
              else "locked" if check.eligible is False else "prereq_unknown" if check.eligible is None
              else "provisional" if check.provisional_for else "retake" if check.retake else "available")
    return status, check.reason, check.reason_code, check.params, check.missing


# ---------- reading ----------

@tool(Nothing, "The student's academic record: program, year, semesters closed, credits earned, GPA estimate, failed "
               "and current courses. No per-course grades.")
def get_academic_record(ts: TurnState, args: Nothing) -> ToolOut:
    data = ts.data()
    graded = [r for r in data.rows if r.grade and not r.in_progress]
    if not graded:
        return ToolOut("insufficient_data", "The study plan has no results yet, so there is no record to show.")
    ctx = ts.ctx()
    source = f"c{len(ts.calls) + 1}"
    earned = sum(r.credits for r in data.rows if r.passed)
    titles = {r.code: r.title for r in data.rows}
    failed = sorted(ctx.student.failed - {r.code for r in data.rows if r.in_progress})
    current = sorted(r.code for r in data.rows if r.in_progress)
    year = ts.env.account.year or math.ceil(next_semester(data.rows) / 2)
    record = {"program": data.program or ts.env.account.program, "year": year,
              "semesters_closed": last_final_semester(data.rows), "credits_earned": earned,
              "gpa": gpa((r.grade, r.credits) for r in graded), "failed": failed, "in_progress": current}
    ts.facts.credits(earned, source)
    for code in failed + current:
        ts.facts.course(code, source, title=titles.get(code))
    card = SourceCard(kind="record", tool="get_academic_record", data={
        **record, "failed": [{"code": c, "title": titles.get(c, "")} for c in failed],
        "in_progress": [{"code": c, "title": titles.get(c, "")} for c in current]})
    return ToolOut(data=record, card=card)


def _search_pool(ts: TurnState, view: PlanView, scope: str) -> dict[str, dict[str, Any]]:
    ctx = ts.ctx()
    pool: dict[str, dict[str, Any]] = {}

    def put(code: str, title: str, credits: int, kind: str, semester: int | None, slot: str | None = None) -> None:
        pool.setdefault(code, {"code": code, "title": title, "credits": credits, "kind": kind, "semester": semester,
                               **({"slot": slot} if slot else {})})

    if scope in ("plan", "all"):
        for c in view.courses:
            course = ctx.courses.get(c.code)
            put(c.code, c.title, c.credits, "elective" if c.source == "slot" else "mandatory",
                course.semester if course else None, c.slot)
    if scope in ("semester", "all"):
        req = ctx.req
        for r in [*req.mandatory, *req.registered, *req.electives, *req.retakes, *req.debts, *req.earlier, *req.ahead]:
            if not r.is_slot:
                put(r.code, r.title, r.credits, r.kind, r.semester)
        for key, ref in plan_slots(ctx).items():
            for o in ctx.elective_options.get(ref.options_key) or []:
                put(o.code, o.title, o.credits, "elective", ref.row.semester, key)
    if scope in ("curriculum", "all"):
        for r in ctx.rows:
            if not r.is_slot:
                put(r.code, r.title, r.credits, r.kind, r.semester)
        for (semester, _), options in ctx.elective_options.items():
            for o in options or []:
                put(o.code, o.title, o.credits, "elective", semester)
    return pool


@tool(FindCoursesIn, "Find courses by code or title. Use it to turn a name into a code; never guess a code.")
def find_courses(ts: TurnState, args: FindCoursesIn) -> ToolOut:
    view = ts.view or ts.current_view()
    pool = _search_pool(ts, view, args.scope)
    q = args.query.casefold().strip()
    words = q.split()
    hits = [c for c in pool.values() if all(w in f"{c['code']} {c['title']}".casefold() for w in words)]
    tags = set(tags_for(args.query))  # "машинное обучение" is not in an English title, but its tag is
    if not hits and tags:
        hits = [c for c in pool.values() if tags & set(tags_for(c["title"]))]
    planned = {c.code for c in view.courses}
    hits.sort(key=lambda c: (c["code"] not in planned, q not in c["code"].casefold(), c["code"]))
    source, out = f"c{len(ts.calls) + 1}", []
    for c in hits[:8]:
        status = _verdict(ts, view, c["code"])[0]
        ts.facts.course(c["code"], source, title=c["title"], credits=c["credits"], verdict=VERDICT_OF_STATUS[status])
        out.append({**c, "in_plan": c["code"] in planned, "status": status})
    return ToolOut(data={"matches": out, "total": len(hits)}, note="" if out else "no course matches the query")


def _course_facts(ts: TurnState, view: PlanView, code: str, source: str) -> tuple[dict[str, Any], SourceCard]:
    ctx = ts.ctx()
    course = ctx.courses.get(code)
    row = next((r for r in ctx.rows if r.code == code and not r.is_slot), None)
    option = next((o for opts in ctx.elective_options.values() for o in opts or [] if o.code == code), None)
    if course is None and row is None and option is None:
        raise questions.QuestionError(f"there is no course {code}; use find_courses to look it up")
    title = course.title if course else row.title if row else option.title
    credits = course.credits if course else row.credits if row else option.credits
    status, reason, reason_code, params, missing = _verdict(ts, view, code)

    def node(c: str, depth: int) -> dict[str, Any]:
        prereq = ctx.courses.get(c)
        passed = c in ctx.student.passed
        out: dict[str, Any] = {"code": c, "title": prereq.title if prereq else "", "passed": passed}
        ts.facts.course(c, source, title=out["title"])
        if not passed and prereq and prereq.requires and depth < 3:
            out["requires"] = [node(r, depth + 1) for r in prereq.requires]
        return out

    chain = [node(c, 1) for c in (course.requires if course else []) if status == "locked"]
    opens = [{"code": c.code, "title": c.title} for c in ctx.courses.values()
             if code in c.requires and c.code not in ctx.student.passed][:6]
    sections = course.sections if course else []
    facts = {"code": code, "title": title, "credits": credits, "kind": course.kind if course else (row.kind if row else "elective"),
             "semester": course.semester if course else (row.semester if row else None),
             "in_plan": any(c.code == code for c in view.courses), "status": status, "reason": reason,
             "reason_code": reason_code, "params": params, "missing": missing, "prerequisite_chain": chain, "opens": opens,
             "sections": {"lectures": sum(s.kind == "lecture" for s in sections),
                          "practices": sum(s.kind == "practice" for s in sections),
                          "labs": sum(s.kind == "lab" for s in sections),
                          "with_seats": sum(s.seats_left > 0 for s in sections),
                          "seats_left": sum(s.seats_left for s in sections)}}
    if course:
        ts.facts.course_data(course, source, VERDICT_OF_STATUS[status])
    titles = {m: (ctx.courses[m].title if m in ctx.courses else "") for m in missing}
    ts.facts.course(code, source, title=title, credits=credits, verdict=VERDICT_OF_STATUS[status],
                    missing=[(m, titles[m]) for m in missing] if status == "locked" else None)
    for c in opens:
        ts.facts.course(c["code"], source, title=c["title"])
    kind = "locked" if status == "locked" else "course"
    card = SourceCard(kind=kind, tool="get_course", ref=code, data={
        "code": code, "title": title, "credits": credits, "status": status, "reason_code": reason_code, "params": params,
        "missing": [{"code": m, "title": titles[m]} for m in missing], "chain": chain, "opens": opens[:3],
        "sections": facts["sections"], "semester": facts["semester"]})
    return facts, card


@tool(CourseIn, "Facts about one course: credits, the verdict for this student and why, the chain of missing "
                "prerequisites when it is locked, what it opens, and a summary of its sections.")
def get_course(ts: TurnState, args: CourseIn) -> ToolOut:
    view = ts.view or ts.current_view()
    data, card = _course_facts(ts, view, args.code, f"c{len(ts.calls) + 1}")
    return ToolOut(data=data, card=card)


def _elective_options(ts: TurnState, view: PlanView, slot: str, source: str) -> tuple[dict[str, Any], SourceCard]:
    try:
        result = ts.service.electives(ts.term_id, slot)
    except PlanError as error:
        slots = ", ".join(s.code for s in view.slots) or "none"
        raise questions.QuestionError(f"{error.message}. Slots of this semester: {slots}") from error
    ctx = ts.ctx()
    current = next((s.choice for s in view.slots if s.code == result.slot), None)

    def compact(f) -> dict[str, Any]:
        course = ctx.courses.get(f.code)
        verdict = "unknown" if f.eligible is None else "open" if f.eligible else "locked"
        if course:
            ts.facts.course_data(course, source, verdict)
        ts.facts.course(f.code, source, title=f.title, credits=f.credits, verdict=verdict)
        return {"code": f.code, "title": f.title, "credits": f.credits, "eligible": f.eligible, "reason": f.reason,
                "reason_code": f.reason_code, "params": f.params, "seats_left": f.seats_left, "fits": f.fits,
                "fits_unchanged": f.fits_unchanged, "unlocks": f.unlocks,
                "signals": [{"name": s.name, "weight": s.weight, "detail": s.detail} for s in f.signals], "score": f.score}

    ranked = [compact(f) for f in result.ranked[:6]]
    unavailable = [compact(f) for f in result.unavailable[:4]]
    data = {"slot": result.slot, "current": current, "ranked": ranked, "unavailable": unavailable}
    return data, SourceCard(kind="electives", tool="get_elective_options", ref=result.slot, data={
        **data, "group": next((s.group for s in view.slots if s.code == result.slot), None)})


@tool(SlotIn, "The options of an elective slot, ranked, with facts and the reasons for their rank.")
def get_elective_options(ts: TurnState, args: SlotIn) -> ToolOut:
    view = ts.view or ts.current_view()
    data, card = _elective_options(ts, view, args.slot, f"c{len(ts.calls) + 1}")
    return ToolOut(data=data, card=card)


def _sections(ts: TurnState, view: PlanView, code: str, source: str) -> tuple[dict[str, Any], SourceCard] | None:
    course = ts.ctx().courses.get(code)
    if course is None or not course.sections:
        return None
    ts.facts.course_data(course, source)
    held = set(view.timetable.section_ids) if view.timetable else set()
    items = [{"id": s.id, "kind": s.kind, "instructor": s.instructor, "seats_left": s.seats_left,
              "meetings": [{"day": sl.weekday, "start": sl.start, "end": sl.end, "room": sl.room} for sl in s.slots],
              "children": s.children, "in_timetable": s.id in held, "pinned": s.id in view.pins} for s in course.sections]
    data = {"code": code, "sections": items, "links_known": course.links_known}
    return data, SourceCard(kind="sections", tool="get_sections", ref=code, data=data)


@tool(CourseIn, "The sections of a course (lectures with their practices and labs): times, instructors, seats, "
                "and which ones are in the timetable now.")
def get_sections(ts: TurnState, args: CourseIn) -> ToolOut:
    view = ts.view or ts.current_view()
    built = _sections(ts, view, args.code, f"c{len(ts.calls) + 1}")
    if built is None:
        return ToolOut("insufficient_data", f"No sections are published for {args.code}.")
    return ToolOut(data=built[0], card=built[1])


# ---------- changing ----------

@tool(EditPlanIn, "Change the plan's courses in one call: add, remove, restore, fill or clear elective slots, skip a "
                  "slot, pin or unpin sections. The timetable is rebuilt by itself. Removing a mandatory course "
                  "comes back as needs_confirmation: the server asks the student.")
def edit_plan(ts: TurnState, args: EditPlanIn) -> ToolOut:
    ops: list[PlanOp] = [RestoreOp(code=c) for c in args.restore] + [AddOp(code=c) for c in args.add]
    ops += [RemoveOp(code=c) for c in args.remove]
    ops += [ChooseElectiveOp(slot=e.slot, code=e.code) for e in args.electives]
    ops += [ClearElectiveOp(slot=s) for s in args.clear_electives] + [SkipSlotOp(slot=s) for s in args.skip_slots]
    ops += [PinOp(section_id=s) for s in args.pin] + [UnpinOp(section_id=s) for s in args.unpin]
    result = _apply(ts, ops)
    _remember_refs(ts, result.results)
    changed = _changed(result)
    confirms = _record(ts, ops, result.results, changed)
    for ref in confirms:
        _ask_confirm(ts, ref)
    items = [_item(op, r) for op, r in zip(ops, result.results, strict=True)]
    view = result.view
    data = {"items": items, "diff": result.diff.model_dump(mode="json"), "credits": view.credits,
            "credit_limit": view.credit_limit, "stage": view.stage, "issues": _issues(view),
            "timetable": timetable_summary(view, changed), "next": view.next_actions}
    if confirms:
        data["note"] = "needs_confirmation: the server asks the student with a card; do not repeat the question"
    statuses = {r.status for r in result.results}
    if statuses <= {"rejected", "unchanged"} and "rejected" in statuses:
        why = "; ".join(f"{r.ref}: {r.message}" for r in result.results if r.status == "rejected")
        return ToolOut("validation_error", f"Nothing was changed. {why}", data=data, view=view)
    return ToolOut(data=data, view=view)


@tool(SetPreferencesIn, "Set timetable wishes. Hard means 'without', 'not earlier than', 'must'; soft means 'preferably'. "
                        "Only the given keys change. The timetable is rebuilt by itself.")
def set_preferences(ts: TurnState, args: SetPreferencesIn) -> ToolOut:
    op = SetPreferencesOp(
        free_days=None if args.free_days is None else [FreeDayPref(day=d.day, hard=d.hard) for d in args.free_days],
        earliest_start=TimeInput(time=args.earliest_start.time, hard=args.earliest_start.hard) if args.earliest_start else None,
        latest_end=TimeInput(time=args.latest_end.time, hard=args.latest_end.hard) if args.latest_end else None,
        minimize_gaps=args.minimize_gaps, avoid_instructors=args.avoid_instructors,
        prefer_instructors=args.prefer_instructors, interests=args.interests, clear=args.clear)
    result = _apply(ts, [op])
    r = result.results[0]
    changed = _changed(result)
    _record(ts, [op], result.results, changed)
    view = result.view
    if r.status == "rejected":
        return ToolOut("validation_error", r.message or "the wishes were not accepted", view=view,
                       data={"items": [_item(op, r)]})
    data: dict[str, Any] = {"preferences": view.preferences.model_dump(mode="json", exclude_defaults=False),
                            "interests": view.interests, "timetable": timetable_summary(view, changed),
                            "credits": view.credits}
    if view.diagnostics and view.unplaced:
        data["diagnostics"] = _diagnostics(view)
    return ToolOut(data=data, view=view)


def _diagnostics(view: PlanView) -> dict[str, Any]:
    d = view.diagnostics
    return {"no_choice": [{"code": u.code, "reason": u.reason, "filters": u.filters} for u in d.no_choice],
            "incompatible_pairs": d.incompatible_pairs,
            "relaxations": [{"kind": r.kind, "ref": r.ref, "cost": r.cost} for r in d.relaxations],
            "drops": [{"code": x.code, "slot": x.slot} for x in d.drops], "search_complete": d.search_complete}


def _alternatives(view: PlanView) -> list[dict[str, Any]]:
    return [{"id": a.id, "labels": a.labels, "penalty": a.penalty, "sections": len(a.section_ids),
             "metrics": a.metrics.model_dump(mode="json") if a.metrics else None} for a in view.alternatives]


@tool(Nothing, "Up to 3 other timetables with labels and metrics, or the diagnostics when none can be built.")
def get_alternatives(ts: TurnState, args: Nothing) -> ToolOut:
    view = ts.set_view(ts.service.alternatives(ts.term_id))
    if view.timetable is None and not view.alternatives:
        return ToolOut("insufficient_data", "There is no timetable to vary: this semester has no sections yet, or the "
                                            "plan is empty.", view=view)
    data: dict[str, Any] = {"alternatives": _alternatives(view)}
    if not view.alternatives:
        data["diagnostics"] = _diagnostics(view) if view.diagnostics else None
        return ToolOut(data=data, note="no other timetable differs enough from the current one", view=view)
    card = SourceCard(kind="alternatives", tool="get_alternatives", data=data)
    return ToolOut(data=data, card=card, view=view)


@tool(AlternativeIn, "Make one of the alternatives from get_alternatives the plan's timetable.")
def select_alternative(ts: TurnState, args: AlternativeIn) -> ToolOut:
    result = _versioned(ts, lambda version: ts.service.select(ts.term_id, args.alternative_id.upper(), version, ts.turn_id))
    ts.set_view(result.view)
    r = result.results[0]
    ts.ops_log.append(f"select:{r.ref}:{r.status}")
    if r.status != "applied":
        ts.say(templates.render_op(ts.lang, None, r))
        return ToolOut("validation_error", r.message or "no such alternative; call get_alternatives", view=result.view)
    ts.say(templates.render_op(ts.lang, None, r), f"variant {r.ref}")
    changed = _changed(result)
    return ToolOut(data={"timetable": timetable_summary(result.view, changed), "credits": result.view.credits},
                   view=result.view)


@tool(Nothing, "Refresh seat counts from SDU. The plan itself is never changed; a full section gets a replacement "
               "proposal that the server offers to the student.")
def refresh_seats(ts: TurnState, args: Nothing) -> ToolOut:
    view = ts.view or ts.current_view()
    if view.term.mode != "live":
        return ToolOut("insufficient_data", "This semester is a preview: it has no sections, so there are no seats.")
    before = {s.id: s.seats_left for c in ts.data().courses.values() for s in c.sections}
    fresh = ts.service.refresh_seats(ts.term_id)
    ts.reload()
    source = f"c{len(ts.calls) + 1}"
    held = set(fresh.timetable.section_ids) if fresh.timetable else set()
    held |= {r.section_id for r in (fresh.final.rows if fresh.final else [])}
    after = {s.id: (c.code, s.seats_left) for c in ts.data().courses.values() for s in c.sections}
    changes = [{"section": i, "before": before.get(i), "after": after[i][1]} for i in sorted(held)
               if i in after and before.get(i) != after[i][1]]
    ts.set_view(fresh)
    for i in held:
        if i in after:
            ts.facts.section(i, after[i][0], source, seats=after[i][1])
    full = [i for i in sorted(held) if i in after and after[i][1] == 0]
    ts.say(t(ts.lang, "seats_done"), "seats refreshed")
    if changes:
        ts.say(t(ts.lang, "seats_changed", changes=join([f"{c['section']}: {c['after']}" for c in changes])))
    for i in full:
        ts.say(t(ts.lang, "seats_full", sid=i))
    data: dict[str, Any] = {"changes": changes, "full_sections": full, "issues": _issues(fresh)}
    if fresh.repair:
        data["repair"] = {"id": fresh.repair.id, "replaced": fresh.repair.replaced, "unresolved": fresh.repair.unresolved,
                          "reasons": fresh.repair.reasons}
        _ask_confirm(ts, f"repair:{fresh.repair.id}")
        ts.say(t(ts.lang, "seats_repair"))
    return ToolOut(data=data, view=fresh)


@tool(Nothing, "'Done': refresh seats, then build the registration checklist with backups. Warnings need the "
               "student's confirmation (the server asks); blocking problems stop it.")
def finalize_plan(ts: TurnState, args: Nothing) -> ToolOut:
    response = _versioned(ts, lambda version: ts.service.finalize(ts.term_id, False, version))
    ts.reload()
    result, view = response.result, ts.set_view(response.view)
    if result.status == "done" and result.final:
        rows = result.final.rows
        source = f"c{len(ts.calls) + 1}"
        for r in rows:
            ts.facts.section(r.section_id, r.course_code, source, [(sl.weekday, sl.start, sl.end) for sl in r.slots],
                             r.seats_left)
        risky = next((r for r in rows if not r.registered and r.seats_left is not None), None)
        data = {"status": "done", "sections": len(rows), "riskiest": [
            {"section": r.section_id, "course": r.course_code, "seats_left": r.seats_left, "backups": len(r.backups)}
            for r in rows if not r.registered][:3], "warnings": _issue_list(result.issues)}
        ts.say(t(ts.lang, "fin_done", n=len(rows)), "finalized")
        if risky:
            ts.say(t(ts.lang, "fin_risky", sid=risky.section_id, seats=risky.seats_left))
        ts.say(t(ts.lang, "fin_portal"))
        return ToolOut(data=data, view=view, card=SourceCard(kind="checklist", tool="finalize_plan", data=data))
    if result.status == "needs_confirmation":
        ts.finalize_issues = result.issues
        _ask_confirm(ts, "finalize")
        return ToolOut(data={"status": "needs_confirmation", "warnings": _issue_list(result.issues),
                             "note": "the server asks the student with a card; do not repeat the question"}, view=view)
    if result.status == "repair_needed" and result.repair:
        _ask_confirm(ts, f"repair:{result.repair.id}")
        ts.say(t(ts.lang, "fin_repair", sid=join(sorted(result.repair.reasons))))
        return ToolOut(data={"status": "repair_needed", "replaced": result.repair.replaced,
                             "note": "the server asks the student with a card; do not repeat the question"}, view=view)
    ts.say(t(ts.lang, "fin_blocked", issues=join([templates.issue_text(ts.lang, i) for i in result.issues])))
    return ToolOut("validation_error", "The checklist cannot be built: " + "; ".join(i.message for i in result.issues),
                   data={"status": "blocked", "issues": _issue_list(result.issues)}, view=view)


def _issue_list(issues) -> list[dict[str, Any]]:
    return [{"code": i.code, "ref": i.ref, "message": i.message} for i in issues]


# ---------- control ----------

@tool(Nothing, "Undo the last change step (a whole earlier turn or click) back to before it.")
def undo_last_change(ts: TurnState, args: Nothing) -> ToolOut:
    view = ts.view or ts.current_view()
    try:
        result = ts.service.undo(ts.term_id)
    except PlanError as error:
        if error.error == "nothing_to_undo":
            ts.say(t(ts.lang, "undo_none"))
            return _error("There is nothing to undo.")
        raise
    summary = view.last_step.summary if view.last_step else ""
    ts.set_view(result.view)
    ts.ops_log.append("undo")
    ts.say(t(ts.lang, "undo_done", summary=summary), f"undo ({summary})")
    return ToolOut(data={"undone": summary, "diff": result.diff.model_dump(mode="json"), "credits": result.view.credits,
                         "timetable": timetable_summary(result.view, _changed(result))}, view=result.view)


@tool(AskQuestionIn, "Ask the student to decide, with buttons. Pick a purpose; the server fills in the options "
                     "(clarify is the only one where you give 2-4 short labels).")
def ask_question(ts: TurnState, args: AskQuestionIn) -> ToolOut:
    labels = [o.label for o in args.options] if args.options else None
    q = questions.build(ts, args.purpose, args.ref, args.title, labels)
    # What the model wrote for a card is checked like its sentences (§8.9).
    if not all(check(text, ts.facts).ok for text in [args.title, *(labels or [])]):
        ts.violations += 1
        log.warning("fact_check_violation kinds=question")
        return ToolOut("validation_error", "The question was not shown: it names data the server cannot confirm.", stop=True)
    ts.ask(q, priority=1)
    return ToolOut(data={"question": q.id, "purpose": q.purpose,
                         "options": [{"id": o.id, "label": o.label} for o in q.options]})


@tool(ShowIn, "Show an extra card when the student asks to see something. Not for facts you only mention.")
def show(ts: TurnState, args: ShowIn) -> ToolOut:
    view = ts.view or ts.current_view()
    source = f"c{len(ts.calls) + 1}"
    kind, ref = args.kind, (args.ref or "").upper() or None
    built: tuple[dict[str, Any], SourceCard] | None
    if kind in ("course", "sections") and not ref:
        return _error(f"show {kind} needs ref: the course code")
    if kind == "course":
        built = _course_facts(ts, view, ref, source)
    elif kind == "sections":
        built = _sections(ts, view, ref, source)
    elif kind == "electives":
        if not ref:
            return _error("show electives needs ref: the slot")
        built = _elective_options(ts, view, ref, source)
    elif kind == "record":
        out = get_academic_record(ts, Nothing())
        return ToolOut(out.status, out.note, {"shown": kind}, card=out.card, explicit=True) if out.card else out
    elif kind == "alternatives":
        if not view.alternatives:
            return _error("there are no alternatives yet; call get_alternatives first")
        data = {"alternatives": _alternatives(view)}
        built = data, SourceCard(kind="alternatives", tool="show", data=data)
    elif kind == "checklist":
        if view.final is None:
            return ToolOut("insufficient_data", "There is no checklist yet; finalize_plan builds it.")
        data = {"rows": [{"section": r.section_id, "course": r.course_code, "seats_left": r.seats_left,
                          "registered": r.registered, "backups": len(r.backups)} for r in view.final.rows],
                "outdated": view.final.outdated}
        built = data, SourceCard(kind="checklist", tool="show", data=data)
    else:
        data = {"issues": _issues(view)}
        built = data, SourceCard(kind="issues", tool="show", data=data)
    if built is None:
        return ToolOut("insufficient_data", f"No sections are published for {ref}.")
    return ToolOut(data={"shown": kind, "ref": ref}, card=built[1], explicit=True)


# ---------- the loop's entry point ----------

def execute(ts: TurnState, call_id: str, name: str, raw: str | dict[str, Any]) -> ToolOut:
    """Run one tool call and record it on the turn, with its card as a candidate for the answer."""
    out = run_tool(ts, name, raw)
    ts.calls.append(Call(id=call_id, name=name, status=out.status, note=out.note))
    if out.view is not None:
        ts.dirty = True
    if out.card is not None:
        ts.candidates.append(Candidate(f"c{len(ts.calls)}", out.card, out.explicit))
    return out
