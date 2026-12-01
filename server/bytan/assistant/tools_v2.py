"""The 14 tools of assistant v2 (spec §8.3), typed over `PlanService`.

Each tool takes a validated input model and returns a `ToolOut`; `run_tool` wraps that in the
`{status, note, data}` envelope the model reads. Tools never write chat text for the student: they record
what happened as `TurnState.sentences` (in the student's language) and `TurnState.actions` (for history).
"""

from __future__ import annotations

import json
import logging
import math
import re
from typing import Annotated, Any, Callable, Literal, Optional

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, ValidationError, model_validator

from bytan.assistant import cards, questions, templates
from bytan.assistant.context import occupied_hard_free_days, window_text
from bytan.assistant.contract import Purpose, SourceCard
from bytan.assistant.facts import COURSE_RE, DAY_STEMS, SECTION_RE, STATUS_VERDICT, TIME_END_SUFFIX, TIME_RE, check
from bytan.assistant.runtime import Call, Candidate, ToolOut, TurnState
from bytan.assistant.templates import join, step_phrase, t
from bytan.domain.electives import tags_for
from bytan.domain.grades import gpa
from bytan.domain.plan import normalize_time, plan_slots, step_text
from bytan.domain.term import last_final_semester, next_semester
from bytan.plan_service import PlanError, describe_op
from bytan.schemas import (
    AddOp, ChooseElectiveOp, ClearElectiveOp, CourseFacts, CourseSections, DayWindowInput, DayWindowPref, FreeDayPref,
    InterestTag, OpResult, PinOp, PlanOp, PlanOpsResult, PlanView, RemoveOp, RestoreOp, Section, SetPreferencesOp,
    SkipSlotOp, TimeInput, UnpinOp, Weekday,
)

log = logging.getLogger(__name__)
MAX_BUNDLES = 12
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
    hard: bool = Field(description="true for 'no classes on', 'without', 'free' (a day said to be free is hard); "
                                    "false only when softened: 'preferably', 'if possible'")


class TimePrefIn(Strict):
    time: str = Field(max_length=8, description="HH:MM; '10' and '10.30' are read too")
    hard: bool = Field(description="true for 'not earlier than', 'must'; false only when softened")


class DayWindowIn(Strict):
    day: Weekday
    earliest_start: Optional[str] = Field(default=None, max_length=8, description="HH:MM; '10' and '10.30' are read too")
    latest_end: Optional[str] = Field(default=None, max_length=8, description="HH:MM; '10' and '10.30' are read too")
    hard: Optional[bool] = Field(default=None, description="true for a limit that must hold ('not later than', 'must'), "
                                 "false when softened; left out, a window with a time is hard and a bias-only window is soft (a bias "
                                 "given alone to a day that has times keeps that day's hardness)")
    bias: Optional[Literal["early", "late"]] = Field(default=None, description="'as early/late as possible' on that day: "
                                                     "a small preference, never a limit")

    @model_validator(mode="after")
    def _something(self) -> "DayWindowIn":
        if not (self.earliest_start or self.latest_end or self.bias):
            raise ValueError("give earliest_start, latest_end or bias for the day")
        return self


class SetPreferencesIn(Strict):
    free_days: Optional[list[DayPrefIn]] = Field(default=None, max_length=6, description="Replaces the free days")
    earliest_start: Optional[TimePrefIn] = Field(default=None, description="For every day; a wish about one day is a day window")
    latest_end: Optional[TimePrefIn] = Field(default=None, description="For every day; a wish about one day is a day window")
    day_windows: Optional[list[DayWindowIn]] = Field(
        default=None, max_length=6, description="Times for ONE weekday, merged into the windows <state> already has: only "
        "the days and fields you give change. With clear=['day_windows'] the list is exactly what you give")
    minimize_gaps: Optional[bool] = None
    avoid_instructors: Optional[list[str]] = Field(default=None, max_length=5)
    prefer_instructors: Optional[list[str]] = Field(default=None, max_length=5)
    interests: Optional[list[InterestTag]] = Field(default=None, max_length=6, description="Only what the student says "
                                                   "they like ('мне интересно', 'I like'); never for 'add a course'")
    clear: list[Literal["free_days", "earliest_start", "latest_end", "day_windows", "avoid_instructors",
                        "prefer_instructors", "interests"]] = Field(default_factory=list, description="Wishes to drop")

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
            result = {}
            for key, value in node.items():
                if key == "properties":
                    result[key] = {name: walk(field) for name, field in value.items()}
                elif key not in ("title", "default"):
                    result[key] = walk(value)
            return result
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


OFFERED_TIME = re.compile(r"(?<!\w)(?:до|после|by|until|before|after|not\s+(?:later|earlier)\s+than|не\s+(?:позже|раньше))\s*"
                          r"(?:[01]?\d|2[0-3]):[0-5]\d", re.I)
OFFERED_KK_DEADLINE = re.compile(
    rf"(?:(?:{'|'.join(DAY_STEMS.values())})(?:\s*:\s*|\s+))?{TIME_RE.pattern}{TIME_END_SUFFIX}", re.I)
CODE_IN_TITLE = re.compile(f"{SECTION_RE.pattern}|{COURSE_RE.pattern}")


def _plain_titles(node: Any) -> Any:
    """A title is SDU's text, for naming a course by. A course code inside one is never a code the answer may use
    ("... add INF451 ..."), so the model is not shown it: it cannot be echoed into the answer."""
    if isinstance(node, dict):
        return {k: CODE_IN_TITLE.sub("…", v) if k == "title" and isinstance(v, str) else _plain_titles(v)
                for k, v in node.items()}
    if isinstance(node, list):
        return [_plain_titles(x) for x in node]
    return node


def envelope(out: ToolOut) -> dict[str, Any]:
    """What the model reads. A result that carries a plan always carries its credit total, so the answer can quote
    the number after a change (the fact check knows it from the same view)."""
    data = out.data if out.view is None or "credits" in out.data else {**out.data, "credits": out.view.credits}
    return {"status": out.status, "note": out.note, "data": _plain_titles(data)}


# ---------- shared helpers ----------

def _versioned(ts: TurnState, call: Callable[[int | None], Any]) -> Any:
    """Run `call(expected_version)` against the version this turn last saw (§7.5). A conflict means the student
    changed the plan: the turn is told (StaleVersion), nothing is overwritten."""
    try:
        return call(ts.version)
    except PlanError as error:
        if error.error == "version_conflict" and error.view is not None:
            raise StaleVersion(error.view) from error
        raise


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
    if occupied := occupied_hard_free_days(view):
        out["occupied_hard_free_days"] = occupied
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


def _remember_refs(ts: TurnState, ops: list[PlanOp], results: list[OpResult]) -> None:
    """Name what the operations were about, so the answer may mention it; a refused course keeps its verdict."""
    for op, r in zip(ops, results, strict=True):
        ts.facts.name(r.ref, "ops")
        code = getattr(op, "code", None) or r.ref  # a refused elective names the slot as its ref
        if r.status == "rejected" and r.reason == "not_eligible":
            found = _lookup(ts, code)
            if found:
                source = f"c{len(ts.calls) + 1}"
                ts.facts.course(code, source, title=found.title, credits=found.credits, verdict="locked",
                                missing=[(m.code, m.title) for m in found.missing] or None)
                card = cards.locked_card(ts.facts, code)  # the refusal is explained on a card, whatever the answer names
                if card:
                    ts.candidates.append(Candidate(source, card, explicit=True))
        for named in ",".join(r.params.get(k, "") for k in ("missing", "missing_co", "codes", "prerequisites")).split(","):
            if named:
                ts.facts.name(named, "ops")


def _item(ts: TurnState, op: PlanOp | None, r: OpResult) -> dict[str, Any]:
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
    fact = ts.facts.courses.get(getattr(op, "code", None) or r.ref) if r.reason == "not_eligible" else None
    if fact and fact.missing:  # _remember_refs found them: the prerequisites not passed, with titles
        item["missing"] = [{"code": c, "title": title} for c, title in fact.missing]
    return item


def _record(ts: TurnState, ops: list[PlanOp], results: list[OpResult], changed: int | None) -> list[str]:
    """Write down what the operations did: sentences for the summary, a line for history, codes for the log."""
    confirms = []
    groups = {s.code: s.group for s in ts.view.slots} if ts.view else {}
    for op, r in zip(ops, results, strict=True):
        ts.ops_log.append(f"{r.op}:{r.ref}:{r.status}")
        if r.status == "applied":
            ts.say(templates.render_op(ts.lang, op, r, groups), _action(op))
        elif r.status in ("rejected", "unchanged"):
            ts.say(templates.render_op(ts.lang, op, r, groups))
        elif r.status == "needs_confirmation" and r.confirm_id:
            confirms.append(r.confirm_id)
            ts.actions.append(f"asked to confirm {r.confirm_id}")
    if changed:
        ts.actions.append(f"timetable: {changed} change{'s' if changed > 1 else ''}")
    return confirms


def _action(op: PlanOp) -> str:
    if op.op != "set_preferences":
        return step_text(describe_op(op))
    parts = []
    for f in op.free_days or []:
        parts.append(f"{f.day} free ({'hard' if f.hard else 'soft'})")
    for key, pref in (("start >=", op.earliest_start), ("end <=", op.latest_end)):
        if pref:
            parts.append(f"{key} {pref.time} ({'hard' if pref.hard else 'soft'})")
    parts.extend(window_text(w) for w in op.day_windows or [])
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


def _lookup(ts: TurnState, code: str) -> CourseFacts | None:
    """The core's facts and verdict for a course; None when the data has no such course."""
    try:
        return ts.service.course(ts.term_id, code)
    except PlanError as error:
        if error.status == 404 and error.error == "not_found":
            return None
        raise


def _status(found: CourseFacts) -> str:
    """A course outside the plan, in the words the plan view uses for the ones inside it."""
    if found.reason_code == "already_passed":
        return "passed"
    if found.reason_code == "in_progress":
        return "in_progress"
    if found.row_status:  # a study-plan row with no course record: nothing to judge it by
        return "no_data"
    if found.reason_code == "option_unavailable":  # not offered this term, though no prerequisite is missing
        return "no_sections"
    if found.eligible is False:
        return "locked"
    if found.eligible is None:
        return "prereq_unknown"
    return "provisional" if found.provisional_for else "retake" if found.reason_code == "retake_open" else "available"


def _plan_course(view: PlanView, code: str):
    return next((c for c in view.courses if c.code == code), None)


def _refs(refs) -> list[dict[str, str]]:
    return [{"code": r.code, "title": r.title} for r in refs]


# ---------- reading ----------

@tool(Nothing, "The student's academic record: program, year, semesters closed, credits earned, GPA estimate, failed "
               "and current courses. No per-course grades.")
def get_academic_record(ts: TurnState, args: Nothing) -> ToolOut:
    ctx = ts.ctx()
    graded = [r for r in ctx.rows if r.grade and not r.in_progress]
    if not graded:
        return ToolOut("insufficient_data", "The study plan has no results yet, so there is no record to show.")
    source = f"c{len(ts.calls) + 1}"
    earned = sum(r.credits for r in ctx.rows if r.passed)
    titles = {r.code: r.title for r in ctx.rows}
    failed = sorted(ctx.student.failed - {r.code for r in ctx.rows if r.in_progress})
    current = sorted(r.code for r in ctx.rows if r.in_progress)
    year = ts.env.account.year or math.ceil(next_semester(ctx.rows) / 2)
    record = {"program": ctx.student.program, "year": year,
              "semesters_closed": last_final_semester(ctx.rows), "credits_earned": earned,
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


@tool(FindCoursesIn, "Find courses by code or title (titles are English). Use it to turn a name into a code, also for "
                     "'add X'; never guess a code. The server picker suffices for 2–4 total matches if all fit the request and the plan is "
                     "unchanged. Otherwise clarify with relevant labels from the results.")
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
    shown = hits[:8]
    statuses = {c.code: c.status for c in reversed(view.courses)}  # the first entry of a code wins
    unplanned = [c["code"] for c in shown if c["code"] not in statuses]
    if unplanned:
        found = ts.service.courses(ts.term_id, unplanned)
        statuses.update({code: _status(f) if f else "no_data" for code, f in found.items()})
    for c in shown:
        status = statuses[c["code"]]
        ts.facts.course(c["code"], source, title=c["title"], credits=c["credits"], verdict=VERDICT_OF_STATUS[status])
        out.append({**c, "in_plan": c["code"] in planned, "status": status})
    ts.matches = out
    return ToolOut(data={"matches": out, "total": len(hits)}, note="" if out else "no course matches the query")


def _course_facts(ts: TurnState, view: PlanView, code: str, source: str) -> tuple[dict[str, Any], SourceCard]:
    ctx = ts.ctx()
    found = _lookup(ts, code)
    if found is None:  # the study plan or an elective list names it, but the data has no course record for it
        row = next((r for r in ctx.rows if r.code == code and not r.is_slot), None)
        option = next((o for opts in ctx.elective_options.values() for o in opts or [] if o.code == code), None)
        named = row or option
        if named is None:
            raise questions.QuestionError(f"there is no course {code}; use find_courses to look it up")
        ts.facts.course(code, source, title=named.title, credits=named.credits)
        facts = {"code": code, "title": named.title, "credits": named.credits, "kind": row.kind if row else "elective",
                 "semester": row.semester if row else None, "in_plan": _plan_course(view, code) is not None,
                 "status": "no_data", "reason": "No course data", "reason_code": "no_course_data", "params": {},
                 "missing": []}
        return facts, SourceCard(kind="course", tool="get_course", ref=code, data={
            "code": code, "title": named.title, "credits": named.credits, "status": "no_data",
            "reason_code": "no_course_data"})
    pc = _plan_course(view, code)
    status = pc.status if pc else _status(found)
    verdict = VERDICT_OF_STATUS[status]

    def node(c: str, depth: int) -> dict[str, Any]:
        prereq = ctx.courses.get(c)
        passed = c in ctx.student.passed
        out: dict[str, Any] = {"code": c, "title": prereq.title if prereq else "", "passed": passed}
        ts.facts.course(c, source, title=out["title"])
        if not passed and prereq and prereq.requires and depth < 3:
            out["requires"] = [node(r, depth + 1) for r in prereq.requires]
        return out

    chain = [node(r.code, 1) for r in found.requires if status == "locked"]
    opens = _refs(found.unlocks[:6])
    summary = _section_counts(found.sections) if found.sections is not None else None  # unknown, not zero
    facts = {"code": code, "title": found.title, "credits": found.credits, "kind": found.kind,
             "semester": found.semester, "in_plan": found.in_plan, "source": found.source, "status": status,
             "reason": found.reason, "reason_code": found.reason_code, "params": found.params,
             "missing": _refs(found.missing), "provisional_for": _refs(found.provisional_for),
             "corequires": _refs(found.corequires), "prerequisite_chain": chain, "opens": opens, "sections": summary}
    ts.facts.course(code, source, title=found.title, credits=found.credits, verdict=verdict,
                    missing=[(m.code, m.title) for m in found.missing] if status == "locked" else None)
    if found.sections:
        ts.facts.course_sections(found.sections, source)
    for ref in [*found.requires, *found.corequires, *found.provisional_for, *found.unlocks[:6]]:
        ts.facts.course(ref.code, source, title=ref.title)
    card = SourceCard(kind="locked" if status == "locked" else "course", tool="get_course", ref=code, data={
        "code": code, "title": found.title, "credits": found.credits, "status": status, "reason_code": found.reason_code,
        "params": found.params, "missing": facts["missing"], "chain": chain, "opens": opens[:3], "sections": summary,
        "semester": found.semester})
    return facts, card


def _unique_sections(sections: CourseSections | None) -> list[Section]:
    """Every section some bundle the portal accepts uses, once."""
    return list({s.id: s for b in (sections.bundles if sections else []) for s in b.sections}.values())


def _section_counts(sections: CourseSections | None) -> dict[str, int]:
    unique = _unique_sections(sections)
    return {"lectures": sum(s.kind == "lecture" for s in unique), "practices": sum(s.kind == "practice" for s in unique),
            "labs": sum(s.kind == "lab" for s in unique), "with_seats": sum(s.seats_left > 0 for s in unique),
            "seats_left": sum(s.seats_left for s in unique)}


@tool(CourseIn, "Facts about one course: credits, the verdict for this student and why (missing prerequisites come "
                "with titles), the chain of missing prerequisites when it is locked, and what it opens. Sections only "
                "as counts (how many, how many have seats); for times, instructors, practices or another teacher use "
                "get_sections.")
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
    try:
        found = ts.service.sections(ts.term_id, code)
    except PlanError as error:
        if error.status == 404 and error.error == "not_found":
            return None
        raise
    if not found.bundles:
        return None
    ts.facts.course_sections(found, source)
    held = set(view.timetable.section_ids) if view.timetable else set()
    items = [{"id": s.id, "kind": s.kind, "instructor": s.instructor, "seats_left": s.seats_left,
              "meetings": [{"day": sl.weekday, "start": sl.start, "end": sl.end, "room": sl.room} for sl in s.slots],
              "children": s.children, "in_timetable": s.id in held, "pinned": s.id in view.pins}
             for s in _unique_sections(found)]
    # The combinations the portal accepts, the ones that fit the timetable first.
    ranked = sorted(found.bundles, key=lambda b: (not b.current, not b.fits, -b.seats_left))
    bundles = [{"sections": b.section_ids, "seats_left": b.seats_left, "fits": b.fits, "current": b.current,
                "pinned": b.pinned} for b in ranked[:MAX_BUNDLES]]
    data = {"code": code, "sections": items, "bundles": bundles, "bundles_total": len(found.bundles),
            "registered": found.registered, "links_known": found.links_known}
    return data, SourceCard(kind="sections", tool="get_sections", ref=code, data=data)


@tool(CourseIn, "The sections of a course (lectures with their practices and labs): times, instructors, seats, "
                "which ones are in the timetable now, and the combinations the portal accepts with whether each "
                "fits the rest of the timetable. Use it for any question about sections, instructors, practice or "
                "lecture times and 'another teacher'; for a course in the plan the server then asks the student "
                "which section to take, so do not ask that yourself.")
def get_sections(ts: TurnState, args: CourseIn) -> ToolOut:
    view = ts.view or ts.current_view()
    built = _sections(ts, view, args.code, f"c{len(ts.calls) + 1}")
    if built is None:
        return ToolOut("insufficient_data", f"No sections are published for {args.code}.")
    data = built[0]  # the card keeps its own data: the hint below is for the model only
    if _offer_sections(ts, view, args.code):
        data = {**data, "question_shown": "the server shows the student the sections to pick from; do not ask again"}
    return ToolOut(data=data, card=built[1])


def _offer_sections(ts: TurnState, view: PlanView, code: str) -> bool:
    """A course of the plan has sections to choose between: the server asks which one, unless the turn already asks
    something. The first kind with a choice (practice, lab, lecture) is offered; the model may ask another."""
    if ts.question is not None or not any(c.code == code for c in view.courses):
        return False
    for kind in ("practice", "lab", "lecture"):
        try:
            q = questions.build(ts, "pick_section", f"{code}:{kind}")
        except questions.QuestionError:
            continue
        if len(q.options) > 1:
            ts.ask(q)
            return True
    return False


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
    _remember_refs(ts, ops, result.results)
    changed = _changed(result)
    confirms = _record(ts, ops, result.results, changed)
    for ref in confirms:
        _ask_confirm(ts, ref)
    items = [_item(ts, op, r) for op, r in zip(ops, result.results, strict=True)]
    view = result.view
    data = {"items": items, "diff": result.diff.model_dump(mode="json"), "credits": view.credits,
            "credit_limit": view.credit_limit, "stage": view.stage, "issues": _issues(view),
            "timetable": timetable_summary(view, changed), "next": view.next_actions}
    if confirms:
        data["note"] = "needs_confirmation: the server asks the student with a card; do not repeat the question"
    if view.diagnostics and view.unplaced:
        data["diagnostics"] = _diagnostics(view)
    statuses = {r.status for r in result.results}
    if statuses <= {"rejected", "unchanged"} and "rejected" in statuses:
        why = "; ".join(f"{r.ref}: {r.message}" for r in result.results if r.status == "rejected")
        return ToolOut("validation_error", f"Nothing was changed. {why}", data=data, view=view)
    return ToolOut(data=data, view=view)


@tool(SetPreferencesIn, "Set timetable wishes. Hard means 'without', 'not earlier than', 'not later than', 'must', 'no "
                        "classes on' and a day said to be free ('пятница свободна'); soft only when softened "
                        "('preferably', 'if possible'). Only the given keys change. A wish about ONE day is a day "
                        "window, never earliest_start/latest_end (those are for every day): 'в понедельник пораньше' "
                        "-> day_windows=[{day:'mon', bias:'early'}]; 'в пятницу не позже 14:00' -> "
                        "day_windows=[{day:'fri', latest_end:'14:00', hard:true}]; 'во вторник не раньше 10, это "
                        "обязательно' -> day_windows=[{day:'tue', earliest_start:'10:00', hard:true}]. Give only the "
                        "day you change: the windows of other days in <state> are kept. The timetable is rebuilt by "
                        "itself. On an applied change, effective describes the stored change. If moved is present, its "
                        "added/removed lists report section changes. For unmet wishes, the result has diagnostics and the server shows concessions "
                        "to pick from.")
def set_preferences(ts: TurnState, args: SetPreferencesIn) -> ToolOut:
    windows = shown = None
    stored_days = [w.day for w in (ts.view or ts.current_view()).preferences.day_windows]
    dropped = stored_days if "day_windows" in args.clear else []
    if args.day_windows is not None:
        windows, shown = _merge_windows((ts.view or ts.current_view()).preferences.day_windows, args.day_windows,
                                        "day_windows" in args.clear)
        dropped = [d for d in stored_days if d not in {w.day for w in windows}]
    op = SetPreferencesOp(
        free_days=None if args.free_days is None else [FreeDayPref(day=d.day, hard=d.hard) for d in args.free_days],
        earliest_start=TimeInput(time=args.earliest_start.time, hard=args.earliest_start.hard) if args.earliest_start else None,
        latest_end=TimeInput(time=args.latest_end.time, hard=args.latest_end.hard) if args.latest_end else None,
        day_windows=windows, minimize_gaps=args.minimize_gaps, avoid_instructors=args.avoid_instructors,
        prefer_instructors=args.prefer_instructors, interests=args.interests, clear=args.clear)
    result = _apply(ts, [op])
    r = result.results[0]
    changed = _changed(result)
    stored = op.model_copy(update={"day_windows": shown})  # the sentence and the history name what changed, not every window
    _record(ts, [stored], result.results, changed)
    view = result.view
    if r.status == "rejected":
        return ToolOut("validation_error", r.message or "the wishes were not accepted", view=view,
                       data={"items": [_item(ts, op, r)]})
    data: dict[str, Any] = {"preferences": view.preferences.model_dump(mode="json", exclude_defaults=False),
                            "interests": view.interests, "timetable": timetable_summary(view, changed),
                            "credits": view.credits}
    if r.status == "applied":
        data["effective"] = _action(stored) + (f"; day windows dropped: {', '.join(dropped)}" if dropped else "")
        if view.timetable is not None and _rescored(op):
            moved = {"added": result.diff.sections_added, "removed": result.diff.sections_removed}
            data["moved"] = moved
            ts.say(templates.timetable_moved(ts.lang, moved["added"], moved["removed"]))
        if op.free_days is not None:
            for meeting in occupied_hard_free_days(view):
                if meeting["registered"]:
                    ts.say(t(ts.lang, "tt_registered_on_free_day", sid=meeting["section"],
                             day=templates.day_name(ts.lang, meeting["day"])))
    if view.diagnostics and view.unplaced:
        data["diagnostics"] = _diagnostics(view)
    return ToolOut(data=data, view=view)


def _rescored(op: SetPreferencesOp) -> bool:
    """Does the op change a wish the timetable is built from (not just the interests)?"""
    return any(v not in (None, []) for k, v in op.model_dump(exclude={"op", "interests", "clear"}).items()) \
        or any(c != "interests" for c in op.clear)


def _window_sig(w: DayWindowInput | DayWindowPref) -> tuple:
    return (w.day, *(normalize_time(x) or x if x else None for x in (w.earliest_start, w.latest_end)), w.hard, w.bias)


def _merge_windows(stored: list[DayWindowPref], given: list[DayWindowIn], replace: bool) -> tuple[list[DayWindowInput], list[DayWindowInput]]:
    """The whole list the op sets (the student's windows plus this change: a day given again keeps the fields it was
    not given), and those of it that differ from what was stored. `replace`: only what was given."""
    by_day = {} if replace else {w.day: DayWindowInput(**w.model_dump()) for w in stored}
    for g in given:
        given_fields = g.model_dump(exclude_none=True)
        if "hard" not in given_fields and (g.earliest_start or g.latest_end):
            given_fields["hard"] = True  # a wish without a softener is hard (a bias alone never is)
        by_day[g.day] = DayWindowInput(**{**(by_day[g.day].model_dump() if g.day in by_day else {}), **given_fields})
    before = {w.day: _window_sig(w) for w in stored}
    return list(by_day.values()), [w for w in by_day.values() if _window_sig(w) != before.get(w.day)]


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
    result = _versioned(ts, lambda version: ts.service.select(ts.term_id, args.alternative_id.upper(), version, ts.turn_id, "assistant"))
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
    refreshed = ts.service.refresh_seats(ts.term_id)
    ts.reload()
    fresh = ts.set_view(refreshed.view)
    source = f"c{len(ts.calls) + 1}"
    held = set(fresh.timetable.section_ids) if fresh.timetable else set()
    held |= {r.section_id for r in (fresh.final.rows if fresh.final else [])}
    seats = {s.id: s for c in ts.ctx().courses.values() for s in c.sections}
    changes = [{"section": c.section_id, "before": c.seats_before, "after": c.seats_after} for c in refreshed.changed]
    for i in held | {c["section"] for c in changes}:
        if i in seats:
            ts.facts.section(i, seats[i].course_code, source, seats=seats[i].seats_left)
    full = [i for i in sorted(held) if i in seats and seats[i].seats_left == 0]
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
        result = ts.service.undo(ts.term_id, "assistant")
    except PlanError as error:
        if error.error == "nothing_to_undo":
            ts.say(t(ts.lang, "undo_none"))
            return _error("There is nothing to undo.")
        raise
    step = view.last_step
    summary = step.summary if step else ""
    ts.set_view(result.view)
    ts.ops_log.append("undo")
    ts.say(t(ts.lang, "undo_done", summary=join([step_phrase(ts.lang, i) for i in step.items]) if step else ""),
           f"undo ({summary})")
    return ToolOut(data={"undone": summary, "diff": result.diff.model_dump(mode="json"), "credits": result.view.credits,
                         "timetable": timetable_summary(result.view, _changed(result))}, view=result.view)


@tool(AskQuestionIn, "Ask the student to decide, with buttons. Pick a purpose; the server fills in the options "
                     "(only clarify takes 2-4 custom labels). Choose relevant labels from find_courses for a broad or mixed result. "
                     "choose_term: any wish to look at or plan another "
                     "semester. Not needed for relax (after diagnostics) and pick_section (after get_sections of a "
                     "course in the plan): the server asks those itself.")
def ask_question(ts: TurnState, args: AskQuestionIn) -> ToolOut:
    labels = [o.label for o in args.options] if args.options else None
    q = questions.build(ts, args.purpose, args.ref, args.title, labels)
    # What the model wrote for a card is checked like its sentences (§8.9). Only an option label of a clarify question
    # may offer a time ("до 12:00") as a choice, and only when it names no course or section: the title and any label
    # with a code state facts.
    def offered(text: str) -> str:
        if CODE_IN_TITLE.search(text):
            return text
        return "" if OFFERED_KK_DEADLINE.fullmatch(text.strip()) else OFFERED_TIME.sub("", text)

    texts = [args.title, *((offered(x) if args.purpose == "clarify" else x) for x in labels or [])]
    if not all(check(text, ts.facts).ok for text in texts):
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

def _offer_relax(ts: TurnState, out: ToolOut) -> None:
    """A result with diagnostics means the request cannot be met as asked: the server offers the concessions it
    computed (§8.4), unless the turn already asks something. Once a later change builds the timetable, they lapse."""
    d = ts.view.diagnostics if ts.view else None
    if d is None or not (d.relaxations or d.drops):
        ts.drop_question("relax")
    elif out.data.get("diagnostics") and ts.question is None:
        ts.ask(questions.build(ts, "relax"))
        out.data["question_shown"] = "the server shows the student the concessions to pick from; do not ask again"


def execute(ts: TurnState, call_id: str, name: str, raw: str | dict[str, Any]) -> ToolOut:
    """Run one tool call and record it on the turn, with its card as a candidate for the answer."""
    out = run_tool(ts, name, raw)
    ts.facts.absorb(out.data)
    ts.calls.append(Call(id=call_id, name=name, status=out.status, note=out.note))
    if out.view is not None:
        ts.dirty = True
        _offer_relax(ts, out)
    if out.card is not None:
        ts.candidates.append(Candidate(f"c{len(ts.calls)}", out.card, out.explicit))
    return out
