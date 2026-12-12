"""The semester plan: operations on the student's decisions, history, and the derived view (spec §4.4-4.8, §6.2).

The same operations serve panel clicks and assistant tools. Everything here is pure: the caller
passes the data, the actor and `now`, and stores the returned state.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Literal

from pydantic import BaseModel

from bytan.catalog import Student
from bytan.domain.conflicts import find_conflicts
from bytan.domain.eligibility import check_course
from bytan.domain.state import AddedCourse, PlanState, TimetableRef
from bytan.domain.term import TermRequirements
from bytan.domain.timetable import DAYS, _norm, backups, build_v2, bundles, measure, meetings_of
from bytan.schemas import (
    AlternativeRef,
    BuildOutcome,
    ChecklistRow,
    Course,
    CurriculumRow,
    ElectiveOption,
    ElectiveOptionsView,
    CourseFacts,
    CourseSections,
    ExcludedCourse,
    FreeDayPref,
    LastStep,
    OpResult,
    PlanCandidate,
    PlanCourse,
    PlanIssue,
    PlanOp,
    DayWindowPref,
    PlanPreferences,
    PlanSlot,
    FinalSnapshot,
    PlanView,
    Preferences,
    PrereqRef,
    SectionBundle,
    StepItem,
    ReasonCode,
    Section,
    SetPreferencesOp,
    Term,
    TimePref,
    Timetable,
    Unplaced,
)

Actor = Literal["student", "assistant", "system"]
HISTORY_LIMIT = 20
SEATS_STALE_AFTER = timedelta(minutes=10)
BLOCKING = {"not_eligible", "timetable_conflict", "preview_term"}
# Ops that change what the student sees but not the plan: no rebuild, no outdated checklist, no history step.
VIEW_ONLY_OPS = {"dismiss_repair"}
SEVERITY = {
    "not_eligible": "blocking", "timetable_conflict": "blocking", "preview_term": "blocking",
    "slot_unchosen": "warning", "over_credit_limit": "warning", "no_sections": "warning",
    "electives_unavailable": "warning", "unplaced": "warning", "section_full": "warning",
    "section_gone": "warning", "pinned_full": "warning", "registered_section_unknown": "warning",
    "final_outdated": "warning",
    "prereq_unknown": "info", "slot_skipped": "info", "mandatory_excluded": "info", "seats_unverified": "info",
}


@dataclass
class PlanContext:
    """Fresh data the plan is read against. Requirements are derived from it on every read (§4.4)."""

    term: Term
    req: TermRequirements
    rows: list[CurriculumRow]
    courses: dict[str, Course]
    student: Student
    credit_limit: int
    today: date  # the data's own date (the demo pins it), never read from the clock here
    # Keyed (curriculum semester, slot key in that semester); None means the options could not be loaded.
    elective_options: dict[tuple[int, str], list[ElectiveOption] | None] = field(default_factory=dict)
    seats_checked_at: datetime | None = None

    @property
    def live(self) -> bool:
        return self.term.mode == "live"


def _check_term(state: PlanState, ctx: PlanContext) -> None:
    if state.term_id != ctx.term.term_id:
        raise ValueError(f"plan of {state.term_id} read against {ctx.term.term_id}")


def slot_keys(slots: list[CurriculumRow]) -> dict[str, CurriculumRow]:
    """Slot rows by key: the row code, with #2, #3 when one semester repeats a slot code."""
    keys: dict[str, CurriculumRow] = {}
    for row in slots:
        key, n = row.code, 1
        while key in keys:
            n += 1
            key = f"{row.code}#{n}"
        keys[key] = row
    return keys


@dataclass
class SlotRef:
    key: str  # what the plan calls the slot: bare for this semester's slots, '<key>@<semester>' for another's
    local: str  # the key inside its own semester; with the semester it addresses the options
    row: CurriculumRow
    own: bool

    @property
    def options_key(self) -> tuple[int, str]:
        return self.row.semester, self.local


def plan_slots(ctx: PlanContext) -> dict[str, SlotRef]:
    """This semester's open slots, then the open slots of other semesters that can be added (debt, earlier)."""
    refs = {k: SlotRef(k, k, r, True) for k, r in slot_keys(ctx.req.slots).items()}
    by_semester: dict[int, list[CurriculumRow]] = {}
    for r in [*ctx.req.debts, *ctx.req.earlier]:
        if r.is_slot:
            by_semester.setdefault(r.semester, []).append(r)
    for semester, rows in sorted(by_semester.items()):
        for local, r in slot_keys(rows).items():
            refs[f"{local}@{semester}"] = SlotRef(f"{local}@{semester}", local, r, False)
    return refs


def from_v1(prefs: Preferences) -> PlanPreferences:
    """v1 account preferences were 'preferred, not required', so they become soft (§4.6)."""
    return PlanPreferences(
        free_days=[FreeDayPref(day=d, hard=False) for d in prefs.free_days],
        earliest_start=TimePref(time=prefs.earliest_start, hard=False) if prefs.earliest_start else None,
    )


def normalize_preferences(prefs: PlanPreferences) -> PlanPreferences:
    """The wishes in one canonical order, so that comparing two of them with == ignores how the client listed them:
    days in week order (a later entry of a day wins), instructors once each, sorted by the name the scorer uses."""
    out = prefs.model_copy(deep=True)
    out.free_days = sorted({f.day: f for f in prefs.free_days}.values(), key=lambda f: DAYS.index(f.day))
    out.day_windows = sorted({w.day: w for w in prefs.day_windows}.values(), key=lambda w: DAYS.index(w.day))
    for key in ("avoid_instructors", "prefer_instructors"):
        names = {_norm(n): n for n in reversed(getattr(prefs, key))}
        setattr(out, key, [names[k] for k in sorted(names)])
    return out


def normalize_time(raw: str) -> str | None:
    """'10' -> '10:00', '9.30' -> '09:30', '10:30' -> '10:30'; None when it is not a time of day."""
    m = re.fullmatch(r"\s*(\d{1,2})(?:[:.\s](\d{2}))?\s*", raw or "")
    if not m:
        return None
    hours, minutes = int(m.group(1)), int(m.group(2) or 0)
    if hours > 23 or minutes > 59:
        return None
    return f"{hours:02d}:{minutes:02d}"


# ---------- composition ----------

@dataclass
class Entry:
    code: str
    title: str
    credits: int
    source: str
    slot: str | None = None


def _index(ctx: PlanContext) -> dict[str, Section]:
    return {s.id: s for c in ctx.courses.values() for s in c.sections}


def slot_choice(state: PlanState, key: str, ref: SlotRef) -> str | None:
    """This semester's slot falls back to the portal cart's pick; another semester's slot is only what the student chose."""
    if ref.own:
        return state.slot_choices.get(key, ref.row.selected_code)
    return state.slot_choices.get(key)


def composition(state: PlanState, ctx: PlanContext) -> list[Entry]:
    """What is in the plan. A course the student is registered for in the portal ('IP') counts as registered
    whatever brought it into the plan: its own row in this semester, or a retake, debt, ahead or added course."""
    req = ctx.req
    entries: list[Entry] = []
    seen: set[str] = set()

    def put(entry: Entry) -> None:
        if entry.code not in seen:
            seen.add(entry.code)
            entries.append(entry)

    for r in req.registered:
        code = r.selected_code if r.is_slot and r.selected_code else r.code
        own = ctx.courses.get(code) if code != r.code else None  # a slot row names its course; show that course
        put(Entry(code, own.title if own else r.title, own.credits if own else r.credits, "registered"))
    for a in state.added:
        ip = next((r for r in ctx.rows if r.code == a.code and r.in_progress), None)
        if ip:
            put(Entry(a.code, ip.title, ip.credits, "registered"))
    for r in req.mandatory:
        if r.code not in state.excluded:
            put(Entry(r.code, r.title, r.credits, "mandatory"))
    for key, ref in plan_slots(ctx).items():
        choice = slot_choice(state, key, ref)
        if choice:
            put(Entry(choice, _title(ctx, choice, ref), _credits(ctx, choice, ref), "slot", key))
    for a in state.added:
        row = next((r for r in ctx.rows if r.code == a.code), None)
        course = ctx.courses.get(a.code)
        put(Entry(a.code, row.title if row else course.title if course else a.code,
                  row.credits if row else course.credits if course else 0, a.source))
    return entries


def _option(ctx: PlanContext, ref: SlotRef, code: str) -> ElectiveOption | None:
    return next((o for o in ctx.elective_options.get(ref.options_key) or [] if o.code == code), None)


def _title(ctx: PlanContext, code: str, ref: SlotRef) -> str:
    opt, course = _option(ctx, ref, code), ctx.courses.get(code)
    return opt.title if opt else course.title if course else code


def _credits(ctx: PlanContext, code: str, ref: SlotRef) -> int:
    opt, course = _option(ctx, ref, code), ctx.courses.get(code)
    return opt.credits if opt and opt.credits else course.credits if course else ref.row.credits


# ---------- eligibility with the plan's context ----------

@dataclass
class Elig:
    eligible: bool | None
    reason: str
    code: ReasonCode
    params: dict[str, str] = field(default_factory=dict)
    missing: list[str] = field(default_factory=list)
    provisional_for: list[str] = field(default_factory=list)


def _provisional(ctx: PlanContext) -> set[str]:
    """Prerequisites being taken now in a semester before the planned one count as met for now (§4.2)."""
    return {r.selected_code if r.is_slot and r.selected_code else r.code
            for r in ctx.rows if r.in_progress and r.semester < ctx.term.semester}


def _passed(ctx: PlanContext, code: str) -> bool:
    return code in ctx.student.passed or any(r.code == code and r.passed for r in ctx.rows)


def _eligibility(ctx: PlanContext, code: str, planned: set[str]) -> Elig:
    course = ctx.courses.get(code)
    if course is None:
        return Elig(None, "BYTAN has no prerequisite data for this course. Check it in the SDU portal", "no_course_data")
    check = check_course(course, ctx.student, planned | {code}, provisional=_provisional(ctx))
    return Elig(check.eligible, check.reason, check.reason_code, check.params, check.missing, check.provisional_for)


# ---------- operations ----------

def _applied(op, ref: str, el: "Elig", message: str) -> OpResult:
    """An add or a slot choice that went through; one that counts only if prerequisites in progress are passed says so."""
    if el.eligible and el.provisional_for:
        return _result(op, ref, "applied", "provisional", el.reason,
                       params={"prerequisites": ",".join(sorted(el.provisional_for))})
    return _result(op, ref, "applied", message=message if el.eligible else el.reason)


def _result(op, ref: str, status: str, reason: str | None = None, message: str = "",
            confirm_id: str | None = None, params: dict[str, str] | None = None) -> OpResult:
    return OpResult(op=op if isinstance(op, str) else op.op, ref=ref, status=status, reason=reason,
                    message=message, confirm_id=confirm_id, params=params or {})


def _drop_pins(state: PlanState, ctx: PlanContext, code: str) -> None:
    course = ctx.courses.get(code)
    ids = {s.id for s in course.sections} if course else set()
    state.pins = [p for p in state.pins if p not in ids]


def _apply_one(state: PlanState, op, ctx: PlanContext, actor: Actor) -> OpResult:
    if not ctx.live and op.op in ("pin", "unpin"):
        return _result(op, op.section_id.strip().upper(), "rejected", "preview_term",
                       "Section pins can change when registration opens for this semester")
    entries = composition(state, ctx)
    in_plan = {e.code: e for e in entries}
    slots = plan_slots(ctx)

    if op.op == "add":
        code = op.code.strip().upper()
        if code in in_plan:
            return _result(op, code, "rejected", "already_in_plan", f"{code} is already in the plan")
        if code in state.excluded:
            state.excluded.remove(code)
            return _result(op, code, "applied", message=f"Restored {code}")
        row = next((r for r in ctx.rows if r.code == code and not r.is_slot), None)
        if row is None:
            return _result(op, code, "rejected", "not_in_curriculum",
                           f"{code} is not in your study plan; an elective goes into its slot with choose_elective")
        if _passed(ctx, code):
            return _result(op, code, "rejected", "already_passed", f"You have already passed {code}")
        if any(r.code == code and r.in_progress for r in ctx.rows):
            return _result(op, code, "rejected", "in_progress", f"You are taking {code} now")
        el = _eligibility(ctx, code, set(in_plan))
        if el.eligible is False:
            return _result(op, code, "rejected", "not_eligible", el.reason, params=el.params)
        kind = ctx.req.candidate_kind(code)
        source = {"retakes": "retake", "debts": "debt", "ahead": "ahead"}.get(kind or "", "added")
        state.added.append(AddedCourse(code=code, source=source))
        return _applied(op, code, el, f"Added {code}")

    if op.op == "remove":
        code = op.code.strip().upper()
        entry = in_plan.get(code)
        if entry is None:
            return _result(op, code, "rejected", "not_in_plan", f"{code} is not in the plan")
        if entry.source == "registered":
            return _result(op, code, "rejected", "registered", f"You are already registered for {code} in the portal")
        # Only the student's own click confirms; nothing the assistant sends can, so it cannot self-approve.
        if entry.source == "mandatory" and actor == "assistant":
            return _result(op, code, "needs_confirmation", "mandatory",
                           f"{code} is a mandatory course of this semester", confirm_id=f"remove:{code}")
        _drop_pins(state, ctx, code)
        if entry.source == "mandatory":
            state.excluded.append(code)
        elif entry.source == "slot":
            if slots[entry.slot].own:
                state.slot_choices[entry.slot] = None
            else:
                state.slot_choices.pop(entry.slot, None)
        else:
            state.added = [a for a in state.added if a.code != code]
        return _result(op, code, "applied", message=f"Removed {code}")

    if op.op == "restore":
        code = op.code.strip().upper()
        if code not in state.excluded:
            return _result(op, code, "rejected", "not_excluded", f"{code} was not removed")
        state.excluded.remove(code)
        return _result(op, code, "applied", message=f"Restored {code}")

    if op.op in ("choose_elective", "clear_elective", "skip_slot", "unskip_slot"):
        ref = slots.get(op.slot)
        if ref is None:
            return _result(op, op.slot, "rejected", "unknown_slot", f"There is no slot {op.slot} in this semester")
        current = slot_choice(state, op.slot, ref)
        if op.op == "choose_elective":
            code = op.code.strip().upper()
            if current == code:
                return _result(op, op.slot, "unchanged", message=f"{code} is already in this slot")
            options = ctx.elective_options.get(ref.options_key)
            if options is None:
                return _result(op, op.slot, "rejected", "electives_unavailable", "The options of this slot did not load")
            option = next((o for o in options if o.code == code), None)
            if option is None:
                return _result(op, op.slot, "rejected", "not_an_option", f"{code} is not an option of this slot")
            if code in in_plan:
                return _result(op, op.slot, "rejected", "already_in_plan", f"{code} is already in the plan")
            if _passed(ctx, code):
                return _result(op, op.slot, "rejected", "already_passed", f"You have already passed {code}")
            if not option.available:
                return _result(op, op.slot, "rejected", "option_unavailable", "The portal does not offer this option right now")
            el = _eligibility(ctx, code, set(in_plan))
            if el.eligible is False:
                return _result(op, op.slot, "rejected", "not_eligible", el.reason, params=el.params)
            if current:
                _drop_pins(state, ctx, current)
            state.slot_choices[op.slot] = code
            state.skipped_slots = [s for s in state.skipped_slots if s != op.slot]
            return _applied(op, op.slot, el, f"{code} fills {op.slot}")
        if op.op == "clear_elective":
            if current is None:
                return _result(op, op.slot, "unchanged")
            _drop_pins(state, ctx, current)
            if ref.own:
                state.slot_choices[op.slot] = None
            else:
                state.slot_choices.pop(op.slot, None)
            return _result(op, op.slot, "applied", message=f"Cleared {op.slot}")
        if not ref.own:
            return _result(op, op.slot, "rejected", "unknown_slot", f"{op.slot} is not a slot of this semester")
        skipping = op.op == "skip_slot"
        if skipping and current:
            # A skipped slot is empty: the chosen course leaves the plan with its pins.
            _drop_pins(state, ctx, current)
            state.slot_choices[op.slot] = None
            if op.slot not in state.skipped_slots:
                state.skipped_slots = [*state.skipped_slots, op.slot]
            return _result(op, op.slot, "applied", message=f"{op.slot} is left empty; {current} left the plan")
        if (op.slot in state.skipped_slots) == skipping:
            return _result(op, op.slot, "unchanged")
        state.skipped_slots = ([*state.skipped_slots, op.slot] if skipping
                               else [s for s in state.skipped_slots if s != op.slot])
        return _result(op, op.slot, "applied")

    if op.op == "pin":
        sid = op.section_id.strip().upper()
        section = next((s for c in ctx.courses.values() for s in c.sections if s.id == sid), None)
        if section is None:
            return _result(op, sid, "rejected", "unknown_section", f"There is no section {sid}")
        entry = in_plan.get(section.course_code)
        if entry is None:
            return _result(op, sid, "rejected", "not_in_plan", f"{section.course_code} is not in the plan")
        if entry.source == "registered":
            return _result(op, sid, "rejected", "registered", f"You are already registered for {section.course_code}")
        if sid in state.pins:
            return _result(op, sid, "unchanged")
        course = ctx.courses[section.course_code]
        by_id = {s.id: s for s in course.sections}
        keep = []
        for p in state.pins:
            other = by_id.get(p)
            if other is None:
                keep.append(p)  # another course's pin, or a section that vanished
            elif other.kind == section.kind:
                continue  # one pin per course and kind: the newest wins
            elif course.links_known and "lecture" in (section.kind, other.kind):
                lecture, part = (section, other) if section.kind == "lecture" else (other, section)
                if lecture.kind == "lecture" and part.id not in lecture.children:
                    continue  # the portal would refuse the pair; the newest pin wins in either order
                keep.append(p)
            else:
                keep.append(p)
        state.pins = keep + [sid]
        return _result(op, sid, "applied", message=f"Pinned {sid}")

    if op.op == "unpin":
        sid = op.section_id.strip().upper()
        if sid not in state.pins:
            return _result(op, sid, "unchanged")
        state.pins = [p for p in state.pins if p != sid]
        return _result(op, sid, "applied", message=f"Unpinned {sid}")

    if op.op == "set_preferences":
        return _set_preferences(state, op)

    if op.op == "dismiss_repair":
        if not ctx.live or state.repair is None or state.repair.id != op.proposal_id:
            return _result(op, op.proposal_id, "rejected", "unknown_proposal", "That replacement is no longer offered")
        state.repair_dismissed = [*state.repair_dismissed, op.proposal_id][-10:]
        state.repair = None
        return _result(op, op.proposal_id, "applied", message="Kept the timetable as it is")

    if op.op == "set_registered":
        return _set_registered(state, op, ctx, actor, in_plan)

    raise ValueError(f"Unknown op {op.op}")


def _set_registered(state: PlanState, op, ctx: PlanContext, actor: Actor, in_plan: dict[str, Entry]) -> OpResult:
    code = op.code.strip().upper()
    if actor != "student":
        return _result(op, code, "rejected", "student_only", "Only the student can correct the sections they registered for")
    entry = in_plan.get(code)
    if entry is None or entry.source != "registered":
        return _result(op, code, "rejected", "not_registered", f"You are not registered for {code} in the portal")
    course = ctx.courses.get(code)
    by_id = {s.id: s for s in course.sections} if course else {}
    ids = list(dict.fromkeys(i.strip().upper() for i in op.section_ids))
    unknown = [i for i in ids if i not in by_id]
    if unknown:
        return _result(op, code, "rejected", "unknown_section", f"{code} has no section {', '.join(unknown)}",
                       params={"sections": ",".join(unknown)})
    if frozenset(ids) not in {frozenset(s.id for s in b) for b in bundles(course)}:
        return _result(op, code, "rejected", "not_a_bundle", "The portal does not accept that combination of sections")
    if {s.id for s in state.registered.get(code, [])} == set(ids):
        return _result(op, code, "unchanged")
    state.registered[code] = [by_id[i].model_copy(deep=True) for i in ids]
    return _result(op, code, "applied", message=f"Registered sections of {code} set")


def _set_preferences(state: PlanState, op: SetPreferencesOp) -> OpResult:
    if not op.model_dump(exclude={"op"}, exclude_defaults=True):
        return _result(op, "preferences", "unchanged")
    times = {}
    for key in ("earliest_start", "latest_end"):
        value = getattr(op, key)
        if value is not None:
            time = normalize_time(value.time)
            if time is None:
                return _result(op, key, "rejected", "invalid_time", f"'{value.time}' is not a time of day")
            times[key] = TimePref(time=time, hard=value.hard)
    windows = {}
    for w in op.day_windows or []:
        bounds = {}
        for key in ("earliest_start", "latest_end"):
            raw = getattr(w, key)
            bounds[key] = None if raw is None else normalize_time(raw)
            if raw is not None and bounds[key] is None:
                return _result(op, f"{w.day}.{key}", "rejected", "invalid_time", f"'{raw}' is not a time of day")
        if bounds["earliest_start"] and bounds["latest_end"] and bounds["earliest_start"] > bounds["latest_end"]:
            return _result(op, w.day, "rejected", "invalid_time",
                           f"{bounds['earliest_start']} is later than {bounds['latest_end']}")
        windows[w.day] = DayWindowPref(day=w.day, hard=w.hard, bias=w.bias, **bounds)
    prefs = state.preferences.model_copy(deep=True)
    interests = list(state.interests)
    for key in op.clear:
        if key == "interests":
            interests = []
        elif key in ("earliest_start", "latest_end"):
            setattr(prefs, key, None)
        else:  # list-valued wishes, day_windows among them
            setattr(prefs, key, [])
    for key, value in times.items():
        setattr(prefs, key, value)
    if op.free_days is not None:
        prefs.free_days = list({f.day: f for f in op.free_days}.values())
    if op.day_windows is not None:
        prefs.day_windows = list(windows.values())
    for key in ("minimize_gaps", "avoid_instructors", "prefer_instructors"):
        value = getattr(op, key)
        if value is not None:
            setattr(prefs, key, value)
    if op.interests is not None:
        interests = list(dict.fromkeys(op.interests))
    prefs = normalize_preferences(prefs)
    if prefs == normalize_preferences(state.preferences) and interests == state.interests:
        return _result(op, "preferences", "unchanged")
    state.preferences, state.interests = prefs, interests
    return _result(op, "preferences", "applied", message="Preferences updated")


@dataclass
class OpsOutcome:
    state: PlanState
    results: list[OpResult]
    changed: bool
    build: BuildOutcome | None = None
    plan_changed: bool = False  # false for an op that only touches what is offered; it writes no history step


def apply_ops(state: PlanState, ops: list[PlanOp], ctx: PlanContext, actor: Actor, now: datetime) -> OpsOutcome:
    """Apply what passes, report what does not. A plan change resets alternatives, outdates the checklist and
    rebuilds the timetable with as few changes as possible (§6.2). The caller records one history step."""
    _check_term(state, ctx)
    new = state.model_copy(deep=True)
    results = [_apply_one(new, op, ctx, actor) for op in ops]
    applied = [r for r in results if r.status == "applied"]
    if not applied:
        return OpsOutcome(state, results, False)
    if all(r.op in VIEW_ONLY_OPS for r in applied):
        new.version += 1
        return OpsOutcome(new, results, True)
    _after_plan_change(new)
    # Only a change to what the timetable is scored on rebuilds fresh; interests alone do not.
    build = rebuild(new, ctx, now, sticky=normalize_preferences(new.preferences) == normalize_preferences(state.preferences))
    return OpsOutcome(new, results, True, build, plan_changed=True)


def _after_plan_change(state: PlanState) -> None:
    state.version += 1
    state.alternatives = []
    state.repair = None
    state.repair_dismissed = []
    if state.final:
        state.final.outdated = True


def plan_courses(state: PlanState, ctx: PlanContext) -> list[Course]:
    """Courses the builder places: in the plan, not registered, with course data."""
    return [ctx.courses[e.code] for e in composition(state, ctx)
            if e.source != "registered" and e.code in ctx.courses]


def _slot_map(state: PlanState, ctx: PlanContext) -> dict[str, str]:
    return {e.code: e.slot for e in composition(state, ctx) if e.slot}


def _kept(state: PlanState, ctx: PlanContext) -> set[str]:
    """Sections of an up-to-date checklist: a rebuild never moves the student off them without asking (§6.3 step 7)."""
    if not state.final or state.final.outdated:
        return set()
    index = _index(ctx)
    return {r.section_id for r in state.final.rows if not r.registered and r.section_id in index}


def rebuild(state: PlanState, ctx: PlanContext, now: datetime, sticky: bool = True) -> BuildOutcome | None:
    """Repair the stored timetable in place; a preview term has no sections, so nothing is built.

    `sticky=False` builds as if fresh (no penalty for moving sections), for a change of wishes: the student
    asked for a different timetable, so staying put must not win. Pins and an up-to-date checklist still hold.
    """
    if not ctx.live:
        state.timetable.built_at = None  # Rebuild around preview edits when this term becomes live again.
        return None
    current = state.timetable.section_ids
    outcome = build_v2(plan_courses(state, ctx), state.preferences, registered=state.registered,
                       pins=set(state.pins), keep=_kept(state, ctx), current=current if sticky else None,
                       mode="repair" if current and sticky else "fresh", limit=1, slots=_slot_map(state, ctx))
    if outcome.timetables:
        ids = outcome.timetables[0].section_ids
    elif current and not outcome.search_complete:
        ids = list(current)  # the search ran out before finding anything: keep what the student has
    else:
        ids = []
    state.timetable = TimetableRef(section_ids=ids, built_at=now)
    return outcome


def make_alternatives(state: PlanState, ctx: PlanContext, limit: int = 3) -> tuple[PlanState, BuildOutcome | None]:
    """Up to `limit` diverse options. Offering them is not a change, so no history step and no version bump."""
    _check_term(state, ctx)
    if not ctx.live:
        return state, None
    outcome = build_v2(plan_courses(state, ctx), state.preferences, registered=state.registered,
                       pins=set(state.pins), mode="alternatives", limit=limit, slots=_slot_map(state, ctx))
    new = state.model_copy(deep=True)
    new.alternatives = [AlternativeRef(id=t.id, section_ids=t.section_ids, labels=t.labels, meetings=t.meetings,
                                       metrics=t.metrics, penalty=t.penalty) for t in outcome.timetables]
    return new, outcome


def select_alternative(state: PlanState, alternative_id: str, ctx: PlanContext, now: datetime) -> tuple[PlanState, OpResult]:
    alt = next((a for a in state.alternatives if a.id == alternative_id), None)
    op = "select_alternative"
    if not ctx.live or alt is None:
        return state, _result(op, alternative_id, "rejected", "unknown_alternative", "That option is no longer offered")
    new = state.model_copy(deep=True)
    new.timetable = TimetableRef(section_ids=list(alt.section_ids), built_at=now)
    _honor_registered(new)
    new.version += 1
    new.repair = None
    new.repair_dismissed = []
    if new.final:
        new.final.outdated = True
    return new, _result(op, alternative_id, "applied")


def apply_repair(state: PlanState, proposal_id: str, ctx: PlanContext, now: datetime) -> tuple[PlanState, OpResult]:
    """Take a replacement the student agreed to. The pin moves with the section; an up-to-date checklist keeps
    its other rows and their ticks (§4.4)."""
    op = "apply_repair"
    proposal = state.repair
    if not ctx.live or proposal is None or proposal.id != proposal_id or sorted(state.timetable.section_ids) != proposal.base_section_ids:
        return state, _result(op, proposal_id, "rejected", "stale_proposal", "The timetable changed since this proposal")
    new = state.model_copy(deep=True)
    new.timetable = TimetableRef(section_ids=list(proposal.section_ids), built_at=now)
    index = _index(ctx)
    known = index | {r.section_id: r for r in (state.final.rows if state.final else [])}
    for old, replacement in proposal.replaced.items():
        if old in new.pins:
            kind = known[old].kind if old in known else proposal.kinds.get(old)
            same = [r for r in replacement if r in index and index[r].kind == kind]
            new.pins = [p for p in new.pins if p != old] + [r for r in same[:1] if r not in new.pins]
    if new.final and not new.final.outdated:
        # Diff the whole timetable: a lecture swap changes its bundle, and repair may move other courses too.
        removed = set(proposal.base_section_ids) - set(proposal.section_ids)
        added_ids = set(proposal.section_ids) - set(proposal.base_section_ids)
        spare = backups(proposal.section_ids, plan_courses(new, ctx), new.preferences, new.registered)
        # Backups depend on the rest of the timetable, so the kept rows get fresh ones too.
        kept = [r if r.registered else r.model_copy(update={"backups": spare.get(r.section_id, [])})
                for r in new.final.rows if r.section_id not in removed]
        added = [checklist_row(index[i], spare.get(i, [])) for i in sorted(added_ids) if i in index]
        new.final.rows = order_rows(kept + added)
        new.final.done = [d for d in new.final.done if d not in removed]
    new.repair = None
    new.repair_dismissed = []
    new.version += 1
    return new, _result(op, proposal_id, "applied")


def checklist_row(section: Section, spare: list, registered: bool = False) -> ChecklistRow:
    return ChecklistRow(section_id=section.id, course_code=section.course_code, kind=section.kind,
                        slots=section.slots, instructor=section.instructor,
                        seats_left=None if registered else section.seats_left, registered=registered,
                        backups=[] if registered else spare)


ID_SUFFIX_KIND = {"N": "lecture", "P": "practice", "L": "lab"}  # SDU section ids end in 01N / 02P / 03L


def gone_row(section_id: str, earlier: ChecklistRow | None) -> ChecklistRow:
    """A timetable section that vanished from the SDU data keeps its checklist row, marked, so the student
    sees the gap (§4.9). What is known about it comes from the last checklist."""
    if earlier:
        return earlier.model_copy(update={"gone": True, "seats_left": None, "backups": []})
    return ChecklistRow(section_id=section_id, course_code=section_id.split("-")[0],
                        kind=ID_SUFFIX_KIND.get(section_id[-1:].upper(), "lecture"), slots=[], instructor="", gone=True)


def order_rows(rows: list[ChecklistRow]) -> list[ChecklistRow]:
    """Riskiest first: vanished sections, then fewest seats; registered rows last."""
    return sorted(rows, key=lambda r: (r.registered, not r.gone,
                                       r.seats_left if r.seats_left is not None else 1 << 30, r.section_id))


# ---------- registered sections (SDU sync, §4.4) ----------

def _section_of_row(r: ChecklistRow) -> Section:
    return Section(id=r.section_id, course_code=r.course_code, kind=r.kind, number="", instructor=r.instructor,
                   capacity=0, enrolled=0, seats_left=r.seats_left or 0, slots=r.slots)


def _held_sections(state: PlanState, code: str, index: dict[str, Section]) -> list[Section]:
    """Which sections a course that turned 'IP' is registered in (§4.4): the checklist when it is up to date;
    else the current timetable when there is no checklist or it agrees with the timetable for this course;
    else unknown, and the student confirms them with 'Fix'."""
    final = state.final
    if final and not final.outdated:
        return [_section_of_row(r) for r in final.rows if r.course_code == code and not r.gone]
    mine = [index[i] for i in state.timetable.section_ids if i in index and index[i].course_code == code]
    if final:
        listed = {r.section_id for r in final.rows if r.course_code == code and not r.registered and not r.gone}
        if listed != {s.id for s in mine}:
            return []
    return [s.model_copy(deep=True) for s in mine]


def sync_registered(state: PlanState, ctx: PlanContext, now: datetime) -> PlanState:
    """Make `registered` follow the portal: fill it for courses that turned 'IP', empty it for courses that left it.

    A portal fact, not a decision: the version grows so other readers see it, but there is no history step and
    undo does not take it back. The rest of the timetable is repaired around the registered sections, and a
    checklist that is up to date stays up to date.
    """
    _check_term(state, ctx)
    entries = composition(state, ctx)
    codes = {e.code for e in entries if e.source == "registered"}
    missing = sorted(codes - set(state.registered))
    left = sorted(set(state.registered) - codes)
    if not missing and not left:
        return state
    new = state.model_copy(deep=True)
    index = _index(ctx)
    still_planned = {e.code for e in entries if e.source != "registered"}
    ordinary: set[str] = set()
    for code in left:
        released = new.registered.pop(code)
        if code in still_planned:
            ids = {s.id for s in released if s.id in index}
            new.timetable.section_ids = sorted(ids | set(new.timetable.section_ids))
            ordinary.add(code)
        elif new.final:
            new.final.rows = [r for r in new.final.rows if r.course_code != code]
    for code in missing:
        found = _held_sections(state, code, index)
        if found:
            new.registered[code] = found
    new.alternatives = []  # built before the change; they would bring registered sections back
    new.repair = None
    new.version += 1
    _honor_registered(new)
    # A registered course whose section is unknown is not BYTAN's to place either: its guessed sections go.
    unknown = tuple(f"{code}-" for code in sorted(codes - set(new.registered)))
    if unknown:
        new.timetable.section_ids = [i for i in new.timetable.section_ids if not i.startswith(unknown)]
    rebuild(new, ctx, now)
    if ordinary and new.final:
        spare = backups(new.timetable.section_ids, plan_courses(new, ctx), new.preferences, new.registered)
        new.final.rows = order_rows([
            r.model_copy(update={"registered": False, "backups": spare.get(r.section_id, []),
                                 "seats_left": index[r.section_id].seats_left if r.section_id in index else None})
            if r.registered and r.course_code in ordinary else r
            for r in new.final.rows])
    # A course whose section stays unknown changes nothing the second time: only a real change moves the version.
    if (not left and not any(c in new.registered for c in missing)
            and new.timetable.section_ids == state.timetable.section_ids):
        return state
    return new


def _honor_registered(state: PlanState) -> None:
    """Make the state agree with `registered`: no timetable section of a registered course (any bundle of it,
    by the '{course code}-' id prefix), and in the checklist exactly its held sections, as registered rows.

    Keyed on the course, not the row id: a restored checklist may list another bundle of it, which the
    student must not be told to register for. Ticks stay on sections that remain.
    """
    held = {s.id for secs in state.registered.values() for s in secs}
    prefixes = tuple(f"{code}-" for code in state.registered)
    state.timetable.section_ids = [i for i in state.timetable.section_ids
                                   if i not in held and not (prefixes and i.startswith(prefixes))]
    if state.final:
        rows = [r for r in state.final.rows if r.course_code not in state.registered]
        rows += [checklist_row(s, [], registered=True) for secs in state.registered.values() for s in secs]
        state.final.rows = order_rows(rows)
        ids = {r.section_id for r in rows}
        state.final.done = [d for d in state.final.done if d in ids]


# ---------- history (§4.4) ----------

class HistoryStep(BaseModel):
    turn_id: str
    actor: Actor
    summary: list[StepItem]
    state: PlanState


def _items(summary: str | StepItem | list[StepItem]) -> list[StepItem]:
    if isinstance(summary, str):
        return [StepItem(code="note", params={"text": summary})]
    return [summary] if isinstance(summary, StepItem) else list(summary)


def step_text(item: StepItem) -> str:
    """The English fallback of one step item."""
    p = item.params
    return {"add": f"+{p.get('code')}", "restore": f"+{p.get('code')}", "remove": f"-{p.get('code')}",
            "choose_elective": f"{p.get('slot')}={p.get('code')}", "clear_elective": f"-{p.get('slot')}",
            "skip_slot": f"skip {p.get('slot')}", "unskip_slot": f"unskip {p.get('slot')}",
            "pin": f"pin {p.get('section')}", "unpin": f"unpin {p.get('section')}",
            "set_registered": f"registered {p.get('code')}",
            "set_preferences": "preferences: " + "; ".join(f"{k} {v}" for k, v in p.items()) if p else "preferences",
            "dismiss_repair": "keep as is", "select_alternative": f"variant {p.get('id')}",
            "apply_repair": f"replace {p['replaced']}" if p.get("replaced") else "replace sections",
            "note": p.get("text", "")}[item.code]


def record(history: list[HistoryStep], before: PlanState, turn_id: str, actor: Actor,
           summary: str | StepItem | list[StepItem]) -> list[HistoryStep]:
    """One step per turn or click. The step opens on the turn's first change and keeps the state from before it,
    so a turn stopped half way is undone exactly as far as it got. A plain string is kept as a `note`."""
    items = _items(summary)
    if history and history[-1].turn_id == turn_id:
        last = history[-1]
        return [*history[:-1], last.model_copy(update={"summary": [*last.summary, *items]})]
    return [*history, HistoryStep(turn_id=turn_id, actor=actor, summary=items, state=before)][-HISTORY_LIMIT:]


def undo(state: PlanState, history: list[HistoryStep]) -> tuple[PlanState, list[HistoryStep]] | None:
    """Back to before the last step: the plan's decisions and its timetable. The checklist and its ticks, the
    registered sections and the version counter move forward and are never dropped (§4.4); a checklist that no
    longer matches the restored timetable is marked outdated."""
    if not history:
        return None
    step = history[-1]
    restored = step.state.model_copy(deep=True)
    restored.version = state.version + 1
    restored.registered = {k: [s.model_copy(deep=True) for s in v] for k, v in state.registered.items()}
    restored.final = state.final.model_copy(deep=True) if state.final else None
    restored.repair = None
    restored.repair_dismissed = []
    _honor_registered(restored)
    if restored.final:
        listed = {r.section_id for r in restored.final.rows if not r.registered}
        before = step.state.final
        if listed != set(restored.timetable.section_ids):
            restored.final.outdated = True
        elif restored.final.outdated and before and not before.outdated and before.seats_at == restored.final.seats_at:
            restored.final.outdated = False  # the step that outdated this checklist is the one undone
    return restored, history[:-1]


# ---------- the derived view (§4.4-4.8) ----------

def _status(entry: Entry, ctx: PlanContext, planned: set[str], bundled: bool) -> tuple[str, Elig]:
    if entry.source == "registered":
        return "registered", Elig(True, "You are registered for it in the portal", "registered")
    el = _eligibility(ctx, entry.code, planned)
    if el.eligible is False:
        return "locked", el
    if el.eligible is None:
        return "prereq_unknown", el
    if ctx.live and not bundled:
        return "no_sections", Elig(True, "No sections are published for this course", "no_sections")
    if el.provisional_for:
        return "provisional", el
    if entry.code in ctx.student.failed:
        return "retake", el
    return "available", el


def _prereq(ctx: PlanContext, code: str) -> PrereqRef:
    course = ctx.courses.get(code)
    row = next((r for r in ctx.rows if r.code == code), None)
    return PrereqRef(code=code, title=course.title if course else row.title if row else code)


def describe(section_ids: list[str], state: PlanState, ctx: PlanContext) -> Timetable | None:
    index = _index(ctx)
    chosen = [index[i] for i in section_ids if i in index]
    fixed = [s for secs in state.registered.values() for s in secs]
    if not chosen and not fixed:
        return None
    courses = plan_courses(state, ctx)
    choices = {c.code: bundles(c) for c in courses}
    penalty, breakdown, metrics = measure(chosen, fixed, state.preferences, choices, None)
    return Timetable(id="current", section_ids=sorted(s.id for s in chosen), meetings=meetings_of(chosen + fixed),
                     penalty=penalty, breakdown=breakdown, metrics=metrics)


def _issue(code: str, ref: str | None, message: str) -> PlanIssue:
    return PlanIssue(code=code, severity=SEVERITY[code], ref=ref, message=message)


def build_view(state: PlanState, ctx: PlanContext, now: datetime, outcome: BuildOutcome | None = None,
               history: list[HistoryStep] | None = None) -> PlanView:
    _check_term(state, ctx)
    entries = composition(state, ctx)
    planned = {e.code for e in entries}
    refs = plan_slots(ctx)
    courses: list[PlanCourse] = []
    issues: list[PlanIssue] = []

    for e in entries:
        course = ctx.courses.get(e.code)
        bundled = bool(course and bundles(course))
        status, el = _status(e, ctx, planned, bundled)
        courses.append(PlanCourse(code=e.code, title=e.title, credits=e.credits, source=e.source, status=status,
                                  reason=el.reason, reason_code=el.code, params=el.params,
                                  missing=[_prereq(ctx, c) for c in el.missing],
                                  provisional_for=[_prereq(ctx, c) for c in el.provisional_for], slot=e.slot))
        if status == "locked":
            issues.append(_issue("not_eligible", e.code, el.reason))
        elif status == "prereq_unknown":
            issues.append(_issue("prereq_unknown", e.code, el.reason))
        if ctx.live and e.source != "registered" and not bundled:
            # Whatever the verdict on the course: 'done' must not drop it silently.
            issues.append(_issue("no_sections", e.code, f"{e.code} has no sections to build a timetable from"))
        if e.source == "registered" and e.code not in state.registered:
            issues.append(_issue("registered_section_unknown", e.code,
                                 f"BYTAN does not know which {e.code} section you are in, so conflicts with it are not checked"))

    plan_slot_views = []
    for key, ref in refs.items():
        choice = slot_choice(state, key, ref)
        if not ref.own and not choice:
            continue  # another semester's slot is in the plan only once the student picked a course for it
        skipped = key in state.skipped_slots
        plan_slot_views.append(PlanSlot(
            code=key, group=ref.row.slot_group, semester=ref.row.semester, credits=ref.row.credits, choice=choice,
            choice_from=None if not choice else "plan" if key in state.slot_choices else "portal", skipped=skipped))
        if ref.own and not choice and skipped:
            issues.append(_issue("slot_skipped", key, f"{key} is left empty on purpose"))
        elif ref.own and not choice:
            issues.append(_issue("slot_unchosen", key, f"No course chosen for {ref.row.slot_group or key}"))
            if ctx.elective_options.get(ref.options_key) is None:
                issues.append(_issue("electives_unavailable", key, f"The options for {key} did not load"))

    excluded = []
    for code in state.excluded:
        row = next((r for r in ctx.rows if r.code == code), None)
        if any(r.code == code for r in ctx.req.mandatory):
            issues.append(_issue("mandatory_excluded", code, f"Mandatory course {code} is removed from the plan"))
        excluded.append(ExcludedCourse(code=code, title=row.title if row else code, credits=row.credits if row else 0,
                                       source="mandatory"))

    credits = sum(e.credits for e in entries)
    if credits > ctx.credit_limit:
        issues.append(_issue("over_credit_limit", None,
                             f"{credits} credits is above the guide of {ctx.credit_limit}; this is a warning, not a block"))

    timetable = describe(state.timetable.section_ids, state, ctx) if ctx.live else None
    unplaced: list[Unplaced] = []
    diagnostics = None
    search_complete = True
    if ctx.live:
        if outcome is None:
            outcome = build_v2(plan_courses(state, ctx), state.preferences, registered=state.registered,
                               pins=set(state.pins), keep=_kept(state, ctx), current=state.timetable.section_ids,
                               mode="repair", limit=1, slots=_slot_map(state, ctx))
        index = _index(ctx)
        # Coverage is judged on the stored timetable, not on what a rebuild would give: a course counts as
        # placed only when the student's timetable really holds one of its sections.
        placed = {index[i].course_code for i in state.timetable.section_ids if i in index}
        why = {u.code: u for u in outcome.unplaced}
        for c in plan_courses(state, ctx):
            if c.code in placed or not bundles(c):
                continue
            u = why.get(c.code) or Unplaced(code=c.code, reason="not_built")
            unplaced.append(u)
            message = (f"{c.code} is not in the timetable yet" if u.reason == "not_built"
                       else f"{c.code} does not fit the timetable ({u.reason})")
            issues.append(_issue("unplaced", c.code, message))
        diagnostics = outcome.diagnostics
        search_complete = outcome.search_complete
        if timetable:
            held = [index[i] for i in timetable.section_ids if i in index]
            fixed = [s for secs in state.registered.values() for s in secs]
            for c in find_conflicts(held + fixed):
                issues.append(_issue("timetable_conflict", c.a, f"{c.a} and {c.b} overlap on {c.weekday} {c.start}-{c.end}"))
            for sid in state.timetable.section_ids:
                if sid not in index:
                    issues.append(_issue("section_gone", sid, f"{sid} is no longer in the SDU data"))
                elif index[sid].seats_left <= 0:
                    code = "pinned_full" if sid in state.pins else "section_full"
                    issues.append(_issue(code, sid, f"{sid} has no seats left"))
        if ctx.seats_checked_at is None or now - ctx.seats_checked_at > SEATS_STALE_AFTER:
            issues.append(_issue("seats_unverified", None, "Seat counts were not refreshed in the last 10 minutes"))

    if state.final and state.final.outdated:
        issues.append(_issue("final_outdated", None, "The plan changed after the checklist was made"))

    stage = _stage(plan_slot_views, state.final if ctx.live else None)
    last = history[-1] if history else None
    view = PlanView(
        term=ctx.term, seats_checked_at=ctx.seats_checked_at, credits=credits, credit_limit=ctx.credit_limit,
        courses=courses, slots=plan_slot_views, candidates=_candidates(ctx, planned, refs, state), excluded=excluded,
        pins=list(state.pins), registered={c: [s.id for s in secs] for c, secs in sorted(state.registered.items())},
        preferences=state.preferences, interests=state.interests, timetable=timetable, unplaced=unplaced,
        search_complete=search_complete, diagnostics=diagnostics, alternatives=state.alternatives if ctx.live else [], issues=issues,
        stage=stage, next_actions=[], repair=state.repair if ctx.live else None, final=state.final if ctx.live else None,
        can_undo=bool(history), last_step=LastStep(actor=last.actor, items=last.summary, summary="; ".join(step_text(i) for i in last.summary)) if last else None,
        version=state.version,
    )
    view.next_actions = next_actions(view)
    return view


def _stage(slots: list[PlanSlot], final: FinalSnapshot | None) -> str:
    # Another semester's slot is listed only once it has a choice, so an empty one here is always this semester's.
    if any(not s.choice and not s.skipped for s in slots):
        return "courses"
    if final and not final.outdated:
        return "final"
    return "timetable"


def _candidates(ctx: PlanContext, planned: set[str], refs: dict[str, SlotRef], state: PlanState) -> list[PlanCandidate]:
    req, out = ctx.req, []
    key_of = {id(ref.row): key for key, ref in refs.items()}
    chosen = {k for k, v in state.slot_choices.items() if v}
    texts = {
        "retake": ("retake_failed", "Failed earlier; you can take it again", {}),
        "debt": ("debt_open", "Not taken in semester {semester}", None),
        "earlier": ("earlier_open", "From semester {semester}, before the one you are planning", None),
        "ahead": ("ahead_open", "From semester {semester}, open in the portal now", None),
        "elective": ("elective_open", "An elective of this semester", {}),
    }
    for kind, rows in (("retake", req.retakes), ("debt", req.debts), ("earlier", req.earlier),
                       ("ahead", req.ahead), ("elective", req.electives)):
        for r in rows:
            key = key_of.get(id(r)) if r.is_slot else None
            if r.code in planned or r.is_slot and (kind not in ("debt", "earlier") or key in chosen):
                continue
            code, text, params = texts[kind]
            params = {"semester": str(r.semester)} if params is None else params
            out.append(PlanCandidate(code=r.code, title=r.title, credits=r.credits, kind=kind, semester=r.semester,
                                     slot_key=key, check_in_portal=kind in ("retake", "debt") and not r.choosable,
                                     reason=text.format(**params), reason_code=code, params=params))
    return out


def next_actions(view: PlanView) -> list[str]:
    """Up to 3, by the fixed priority of §4.5. The assistant offers the next step from this list only."""
    acts = [f"choose_elective:{s.code}" for s in view.slots if not s.choice and not s.skipped]
    acts += [f"decide_retake:{c.code}" for c in view.candidates if c.kind == "retake"]
    acts += [f"resolve_issue:{i.code}" for i in view.issues if i.severity == "blocking"]
    live = view.term.mode == "live"
    if live and view.timetable:
        acts.append("show_timetable")
        if not view.alternatives:
            acts.append("show_alternatives")
    blocking = any(i.severity == "blocking" for i in view.issues)
    if live and view.stage == "timetable" and view.timetable and not blocking:
        acts.append("finalize")
    if live and view.stage == "final":
        acts.append("refresh_seats")
    return list(dict.fromkeys(acts))[:3]


# ---------- electives of one slot (§6.4) ----------

def elective_view(state: PlanState, ctx: PlanContext, slot: str) -> ElectiveOptionsView | None:
    """Ranked options of a slot, each judged as if the slot's current choice were not there: choosing an option
    replaces it, so its sections are not an obstacle and its course is not a prerequisite partner. None when the
    slot is unknown or its options did not load."""
    from bytan.domain.electives import option_facts, rank

    _check_term(state, ctx)
    ref = plan_slots(ctx).get(slot)
    options = ctx.elective_options.get(ref.options_key) if ref else None
    if ref is None or options is None:
        return None
    current = slot_choice(state, slot, ref)
    entries = [e for e in composition(state, ctx) if e.code != current]
    planned = {e.code for e in entries}
    courses = [ctx.courses[e.code] for e in entries if e.source != "registered" and e.code in ctx.courses]
    own = {s.id for s in ctx.courses[current].sections} if current in ctx.courses else set()
    timetable = [i for i in state.timetable.section_ids if i not in own]
    facts = [option_facts(o, ctx.courses.get(o.code), student=ctx.student, planned=planned, interests=list(state.interests),
                          curriculum=list(ctx.courses.values()), plan_courses=courses, timetable=timetable,
                          registered=state.registered, prefs=state.preferences, provisional=_provisional(ctx))
             for o in options]
    return rank(slot, facts)


# ---------- the sections of one course (the picker, 'pin' from the grid) ----------

def course_sections(state: PlanState, ctx: PlanContext, code: str) -> CourseSections | None:
    """Every combination the portal accepts for a course, with times, seats, and whether it fits the plan's timetable."""
    code = code.strip().upper()
    course = ctx.courses.get(code)
    if course is None:
        return None
    index = _index(ctx)
    held = {i for i in state.timetable.section_ids if i in index and index[i].course_code != code}
    rest = [index[i] for i in held] + [s for secs in state.registered.values() for s in secs if s.course_code != code]
    from bytan.domain.timetable import clash, intervals

    mine = set(state.timetable.section_ids) | {s.id for s in state.registered.get(code, [])}
    pins = {p for p in state.pins if p in {s.id for s in course.sections}}
    out = []
    for b in bundles(course):
        ids = [s.id for s in b]
        out.append(SectionBundle(section_ids=ids, sections=list(b), seats_left=min(s.seats_left for s in b),
                                 current=set(ids) <= mine, fits=not clash(intervals(b), intervals(rest)),
                                 pinned=bool(pins) and pins <= set(ids)))
    return CourseSections(code=code, title=course.title, links_known=course.links_known, bundles=out,
                          registered=[s.id for s in state.registered.get(code, [])], pins=sorted(pins))


def _unoffered(ctx: PlanContext, code: str) -> bool:
    """The portal lists the course as an elective option but offers it in none of its slots right now."""
    listed = [o for options in ctx.elective_options.values() for o in options or [] if o.code == code]
    return bool(listed) and not any(o.available for o in listed)


def _row_facts(state: PlanState, ctx: PlanContext, code: str, entry: Entry | None) -> CourseFacts | None:
    """A curriculum row with no Course record (no prerequisite or section data): what the row itself says."""
    row = next((r for r in ctx.rows if r.code == code and not r.is_slot), None)
    if row is None:
        return None
    if row.passed:
        eligible, reason, reason_code = False, f"You have already passed {code}", "already_passed"
    elif row.in_progress:
        eligible, reason, reason_code = False, f"You are taking {code} now", "in_progress"
    else:
        eligible, reason, reason_code = None, "BYTAN has no prerequisite or section data for this course. Check it in the SDU portal", "no_course_data"
    status = "passed" if row.passed else "in_progress" if row.in_progress else "failed" if row.grade else "planned"
    return CourseFacts(
        code=code, title=row.title, credits=row.credits, ects=row.ects, kind=row.kind, department="",
        semester=row.semester, requisites_text=row.requisites_text, prerequisites_known=False,
        requires=[], corequires=[], unlocks=[], in_plan=entry is not None, source=entry.source if entry else None,
        eligible=eligible, reason=reason, reason_code=reason_code, row_status=status, sections=None,
    )


def course_facts(state: PlanState, ctx: PlanContext, code: str) -> CourseFacts | None:
    """A course outside the plan view: its facts, the verdict with the provisional rule applied, what it
    unlocks, and its sections. A curriculum row with no course record answers from the row alone. None when
    the data knows neither."""
    code = code.strip().upper()
    course = ctx.courses.get(code)
    entries = composition(state, ctx)
    planned = {e.code for e in entries}
    entry = next((e for e in entries if e.code == code), None)
    if course is None:
        return _row_facts(state, ctx, code, entry)
    el = _eligibility(ctx, code, planned)
    if el.eligible is not False and _unoffered(ctx, code):
        el = Elig(False, "The portal does not offer this option right now", "option_unavailable")
    unlocks = sorted(c.code for c in ctx.courses.values() if code in c.requires and not _passed(ctx, c.code))
    return CourseFacts(
        code=code, title=course.title, credits=course.credits, ects=course.ects, kind=course.kind,
        department=course.department, semester=course.semester, requisites_text=course.requisites_text,
        prerequisites_known=course.prerequisites_known,
        requires=[_prereq(ctx, c) for c in course.requires], corequires=[_prereq(ctx, c) for c in course.corequires],
        unlocks=[_prereq(ctx, c) for c in unlocks], in_plan=entry is not None, source=entry.source if entry else None,
        eligible=el.eligible, reason=el.reason, reason_code=el.code, params=el.params,
        missing=[_prereq(ctx, c) for c in el.missing], provisional_for=[_prereq(ctx, c) for c in el.provisional_for],
        sections=course_sections(state, ctx, code),
    )
