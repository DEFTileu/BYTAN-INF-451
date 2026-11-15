"""The semester plan: operations on the student's decisions, history, and the derived view (spec §4.4-4.8, §6.2).

The same operations serve panel clicks and assistant tools. Everything here is pure: the caller
passes the data, the actor and `now`, and stores the returned state.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal

from pydantic import BaseModel

from bytan.catalog import Student
from bytan.domain.conflicts import find_conflicts
from bytan.domain.eligibility import check_course
from bytan.domain.term import TermRequirements
from bytan.domain.timetable import backups, build_v2, bundles, measure, meetings_of
from bytan.schemas import (
    AddedCourse,
    AlternativeRef,
    BuildOutcome,
    ChecklistRow,
    Course,
    CurriculumRow,
    ElectiveOption,
    FreeDayPref,
    OpResult,
    PlanCandidate,
    PlanCourse,
    PlanIssue,
    PlanOp,
    PlanPreferences,
    PlanSlot,
    PlanState,
    PlanView,
    Preferences,
    Section,
    SetPreferencesOp,
    Term,
    TimePref,
    Timetable,
    TimetableRef,
)

Actor = Literal["student", "assistant", "system"]
HISTORY_LIMIT = 20
SEATS_STALE_AFTER = timedelta(minutes=10)
BLOCKING = {"not_eligible", "timetable_conflict"}
SEVERITY = {
    "not_eligible": "blocking", "timetable_conflict": "blocking",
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
    elective_options: dict[str, list[ElectiveOption] | None] = field(default_factory=dict)
    seats_checked_at: datetime | None = None

    @property
    def live(self) -> bool:
        return self.term.mode == "live"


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


def from_v1(prefs: Preferences) -> PlanPreferences:
    """v1 account preferences were 'preferred, not required', so they become soft (§4.6)."""
    return PlanPreferences(
        free_days=[FreeDayPref(day=d, hard=False) for d in prefs.free_days],
        earliest_start=TimePref(time=prefs.earliest_start, hard=False) if prefs.earliest_start else None,
    )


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


def composition(state: PlanState, ctx: PlanContext) -> list[Entry]:
    req = ctx.req
    entries: list[Entry] = []
    for r in req.registered:
        code = r.selected_code if r.is_slot and r.selected_code else r.code
        entries.append(Entry(code, r.title, r.credits, "registered"))
    for r in req.mandatory:
        if r.code not in state.excluded:
            entries.append(Entry(r.code, r.title, r.credits, "mandatory"))
    for key, row in slot_keys(req.slots).items():
        choice = slot_choice(state, key, row)
        if choice:
            entries.append(Entry(choice, _title(ctx, choice, key), _credits(ctx, choice, key, row), "slot", key))
    for a in state.added:
        row = next((r for r in ctx.rows if r.code == a.code), None)
        course = ctx.courses.get(a.code)
        entries.append(Entry(a.code, row.title if row else course.title if course else a.code,
                             row.credits if row else course.credits if course else 0, a.source))
    return entries


def slot_choice(state: PlanState, key: str, row: CurriculumRow) -> str | None:
    return state.slot_choices.get(key, row.selected_code)


def _option(ctx: PlanContext, slot: str, code: str) -> ElectiveOption | None:
    return next((o for o in ctx.elective_options.get(slot) or [] if o.code == code), None)


def _title(ctx: PlanContext, code: str, slot: str) -> str:
    opt, course = _option(ctx, slot, code), ctx.courses.get(code)
    return opt.title if opt else course.title if course else code


def _credits(ctx: PlanContext, code: str, slot: str, row: CurriculumRow) -> int:
    opt, course = _option(ctx, slot, code), ctx.courses.get(code)
    return opt.credits if opt and opt.credits else course.credits if course else row.credits


# ---------- operations ----------

def _result(op, ref: str, status: str, reason: str | None = None, message: str = "", confirm_id: str | None = None) -> OpResult:
    return OpResult(op=op if isinstance(op, str) else op.op, ref=ref, status=status, reason=reason, message=message, confirm_id=confirm_id)


def _drop_pins(state: PlanState, ctx: PlanContext, code: str) -> None:
    course = ctx.courses.get(code)
    ids = {s.id for s in course.sections} if course else set()
    state.pins = [p for p in state.pins if p not in ids]


def _passed(ctx: PlanContext, code: str) -> bool:
    return code in ctx.student.passed or any(r.code == code and r.passed for r in ctx.rows)


def _eligibility(ctx: PlanContext, code: str, planned: set[str]) -> tuple[bool | None, str]:
    course = ctx.courses.get(code)
    if course is None:
        return None, "BYTAN has no prerequisite data for this course. Check it in the SDU portal"
    check = check_course(course, ctx.student, planned | {code})
    return check.eligible, check.reason


def _apply_one(state: PlanState, op, ctx: PlanContext, actor: Actor) -> OpResult:
    entries = composition(state, ctx)
    in_plan = {e.code: e for e in entries}
    slots = slot_keys(ctx.req.slots)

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
        if row.in_progress:
            return _result(op, code, "rejected", "in_progress", f"You are taking {code} now")
        eligible, reason = _eligibility(ctx, code, set(in_plan))
        if eligible is False:
            return _result(op, code, "rejected", "not_eligible", reason)
        kind = ctx.req.candidate_kind(code)
        source = {"retakes": "retake", "debts": "debt", "ahead": "ahead"}.get(kind or "", "added")
        state.added.append(AddedCourse(code=code, source=source))
        return _result(op, code, "applied", message=reason if eligible is None else f"Added {code}")

    if op.op == "remove":
        code = op.code.strip().upper()
        entry = in_plan.get(code)
        if entry is None:
            return _result(op, code, "rejected", "not_in_plan", f"{code} is not in the plan")
        if entry.source == "registered":
            return _result(op, code, "rejected", "registered", f"You are already registered for {code} in the portal")
        # Only the student's own click confirms; the assistant's `confirmed` is ignored so it cannot self-approve.
        if entry.source == "mandatory" and actor == "assistant":
            return _result(op, code, "needs_confirmation", "mandatory",
                           f"{code} is a mandatory course of this semester", confirm_id=f"remove:{code}")
        _drop_pins(state, ctx, code)
        if entry.source == "mandatory":
            state.excluded.append(code)
        elif entry.source == "slot":
            state.slot_choices[entry.slot] = None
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
        if op.slot not in slots:
            return _result(op, op.slot, "rejected", "unknown_slot", f"There is no slot {op.slot} in this semester")
        current = slot_choice(state, op.slot, slots[op.slot])
        if op.op == "choose_elective":
            code = op.code.strip().upper()
            if current == code:
                return _result(op, op.slot, "unchanged", message=f"{code} is already in this slot")
            options = ctx.elective_options.get(op.slot)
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
                return _result(op, op.slot, "rejected", "not_eligible", "The portal does not offer this option right now")
            eligible, reason = _eligibility(ctx, code, set(in_plan))
            if eligible is False:
                return _result(op, op.slot, "rejected", "not_eligible", reason)
            if current:
                _drop_pins(state, ctx, current)
            state.slot_choices[op.slot] = code
            state.skipped_slots = [s for s in state.skipped_slots if s != op.slot]
            return _result(op, op.slot, "applied", message=reason if eligible is None else f"{code} fills {op.slot}")
        if op.op == "clear_elective":
            if current is None:
                return _result(op, op.slot, "unchanged")
            _drop_pins(state, ctx, current)
            state.slot_choices[op.slot] = None
            return _result(op, op.slot, "applied", message=f"Cleared {op.slot}")
        skipping = op.op == "skip_slot"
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
        kinds = {s.id: s.kind for s in course.sections}
        keep = []
        for p in state.pins:
            if p not in kinds:
                keep.append(p)
            elif kinds[p] == section.kind or section.kind == "lecture" and course.links_known and p not in section.children:
                continue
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

    raise ValueError(f"Unknown op {op.op}")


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
    prefs = state.preferences.model_copy(deep=True)
    interests = list(state.interests)
    for key in op.clear:
        if key == "interests":
            interests = []
        elif key in ("earliest_start", "latest_end"):
            setattr(prefs, key, None)
        else:
            setattr(prefs, key, [])
    for key, value in times.items():
        setattr(prefs, key, value)
    if op.free_days is not None:
        prefs.free_days = list({f.day: f for f in op.free_days}.values())
    for key in ("minimize_gaps", "avoid_instructors", "prefer_instructors"):
        value = getattr(op, key)
        if value is not None:
            setattr(prefs, key, value)
    if op.interests is not None:
        interests = list(dict.fromkeys(op.interests))
    state.preferences, state.interests = prefs, interests
    return _result(op, "preferences", "applied", message="Preferences updated")


@dataclass
class OpsOutcome:
    state: PlanState
    results: list[OpResult]
    changed: bool
    build: BuildOutcome | None = None


def apply_ops(state: PlanState, ops: list[PlanOp], ctx: PlanContext, actor: Actor, now: datetime) -> OpsOutcome:
    """Apply what passes, report what does not. A change resets alternatives, outdates the checklist and
    rebuilds the timetable with as few changes as possible (§6.2). The caller records one history step."""
    new = state.model_copy(deep=True)
    results = [_apply_one(new, op, ctx, actor) for op in ops]
    changed = any(r.status == "applied" for r in results)
    if not changed:
        return OpsOutcome(state, results, False)
    _after_plan_change(new)
    build = rebuild(new, ctx, now)
    return OpsOutcome(new, results, True, build)


def _after_plan_change(state: PlanState) -> None:
    state.version += 1
    state.alternatives = []
    state.repair = None
    if state.final:
        state.final.outdated = True


def plan_courses(state: PlanState, ctx: PlanContext) -> list[Course]:
    """Courses the builder places: in the plan, not registered, with course data."""
    return [ctx.courses[e.code] for e in composition(state, ctx)
            if e.source != "registered" and e.code in ctx.courses]


def _slot_map(state: PlanState, ctx: PlanContext) -> dict[str, str]:
    return {e.code: e.slot for e in composition(state, ctx) if e.slot}


def rebuild(state: PlanState, ctx: PlanContext, now: datetime) -> BuildOutcome | None:
    """Repair the stored timetable in place; a preview term has no sections, so nothing is built."""
    if not ctx.live:
        return None
    current = state.timetable.section_ids
    outcome = build_v2(plan_courses(state, ctx), state.preferences, registered=state.registered,
                       pins=set(state.pins), current=current, mode="repair" if current else "fresh", limit=1,
                       slots=_slot_map(state, ctx))
    ids = outcome.timetables[0].section_ids if outcome.timetables else []
    state.timetable = TimetableRef(section_ids=ids, built_at=now)
    return outcome


def make_alternatives(state: PlanState, ctx: PlanContext, limit: int = 3) -> tuple[PlanState, BuildOutcome | None]:
    """Up to `limit` diverse options. Offering them is not a change, so no history step and no version bump."""
    if not ctx.live:
        return state, None
    outcome = build_v2(plan_courses(state, ctx), state.preferences, registered=state.registered,
                       pins=set(state.pins), mode="alternatives", limit=limit, slots=_slot_map(state, ctx))
    new = state.model_copy(deep=True)
    new.alternatives = [AlternativeRef(id=t.id, section_ids=t.section_ids, labels=t.labels) for t in outcome.timetables]
    return new, outcome


def select_alternative(state: PlanState, alternative_id: str, now: datetime) -> tuple[PlanState, OpResult]:
    alt = next((a for a in state.alternatives if a.id == alternative_id), None)
    op = "select_alternative"
    if alt is None:
        return state, _result(op, alternative_id, "rejected", "unknown_alternative", "That option is no longer offered")
    new = state.model_copy(deep=True)
    new.timetable = TimetableRef(section_ids=list(alt.section_ids), built_at=now)
    _honor_registered(new)
    new.version += 1
    new.repair = None
    if new.final:
        new.final.outdated = True
    return new, _result(op, alternative_id, "applied")


def apply_repair(state: PlanState, proposal_id: str, ctx: PlanContext, now: datetime) -> tuple[PlanState, OpResult]:
    """Take a replacement the student agreed to. The pin moves with the section; an up-to-date checklist keeps
    its other rows and their ticks (§4.4)."""
    op = "apply_repair"
    proposal = state.repair
    if proposal is None or proposal.id != proposal_id or sorted(state.timetable.section_ids) != proposal.base_section_ids:
        return state, _result(op, proposal_id, "rejected", "stale_proposal", "The timetable changed since this proposal")
    new = state.model_copy(deep=True)
    new.timetable = TimetableRef(section_ids=list(proposal.section_ids), built_at=now)
    index = {s.id: s for c in ctx.courses.values() for s in c.sections}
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
    new.version += 1
    return new, _result(op, proposal_id, "applied")


def checklist_row(section: Section, spare: list, registered: bool = False) -> ChecklistRow:
    return ChecklistRow(section_id=section.id, course_code=section.course_code, kind=section.kind,
                        slots=section.slots, instructor=section.instructor,
                        seats_left=None if registered else section.seats_left, registered=registered,
                        backups=[] if registered else spare)


def order_rows(rows: list[ChecklistRow]) -> list[ChecklistRow]:
    """Riskiest first (fewest seats); registered rows last."""
    return sorted(rows, key=lambda r: (r.registered, r.seats_left if r.seats_left is not None else 1 << 30, r.section_id))


# ---------- registered sections (SDU sync, §4.4) ----------

def sync_registered(state: PlanState, ctx: PlanContext) -> PlanState:
    """Fill `registered` for courses that turned 'IP', from the checklist snapshot or the current timetable.

    A portal fact, not a decision: no history step, no version bump, and undo keeps it.
    """
    codes = {e.code for e in composition(state, ctx) if e.source == "registered"}
    missing = codes - set(state.registered)
    if not missing:
        return state
    new = state.model_copy(deep=True)
    index = {s.id: s for c in ctx.courses.values() for s in c.sections}
    for code in sorted(missing):
        rows = [r for r in (state.final.rows if state.final else []) if r.course_code == code]
        found = [Section(id=r.section_id, course_code=code, kind=r.kind, number="", instructor=r.instructor,
                         capacity=0, enrolled=0, seats_left=r.seats_left or 0, slots=r.slots) for r in rows]
        if not found:
            found = [index[i] for i in state.timetable.section_ids if i in index and index[i].course_code == code]
        if found:
            new.registered[code] = found
    if set(new.registered) != set(state.registered):
        # Alternatives built before the registration would bring its sections back.
        new.alternatives = []
    _honor_registered(new)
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
    summary: list[str]
    state: PlanState


def record(history: list[HistoryStep], before: PlanState, turn_id: str, actor: Actor, summary: str) -> list[HistoryStep]:
    """One step per turn or click. The step opens on the turn's first change and keeps the state from before it,
    so a turn stopped half way is undone exactly as far as it got."""
    if history and history[-1].turn_id == turn_id:
        last = history[-1]
        return [*history[:-1], last.model_copy(update={"summary": [*last.summary, summary]})]
    return [*history, HistoryStep(turn_id=turn_id, actor=actor, summary=[summary], state=before)][-HISTORY_LIMIT:]


def undo(state: PlanState, history: list[HistoryStep]) -> tuple[PlanState, list[HistoryStep]] | None:
    """Back to before the last step. Ticks, registered sections and the version counter move forward."""
    if not history:
        return None
    restored = history[-1].state.model_copy(deep=True)
    restored.version = state.version + 1
    restored.registered = {k: [s.model_copy(deep=True) for s in v] for k, v in state.registered.items()}
    _honor_registered(restored)
    restored.repair = None
    if restored.final and state.final:
        rows = {r.section_id for r in restored.final.rows}
        restored.final.done = [d for d in state.final.done if d in rows]
    return restored, history[:-1]


# ---------- the derived view (§4.4-4.8) ----------

def _status(entry: Entry, ctx: PlanContext, planned: set[str], bundled: bool) -> tuple[str, str]:
    if entry.source == "registered":
        return "registered", "You are registered for it in the portal"
    eligible, reason = _eligibility(ctx, entry.code, planned)
    if eligible is False:
        return "locked", reason
    if eligible is None:
        return "prereq_unknown", reason
    if ctx.live and not bundled:
        return "no_sections", "No sections are published for this course"
    if entry.code in ctx.student.failed:
        return "retake", reason
    return "available", reason


def describe(section_ids: list[str], state: PlanState, ctx: PlanContext) -> Timetable | None:
    index = {s.id: s for c in ctx.courses.values() for s in c.sections}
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


def build_view(state: PlanState, ctx: PlanContext, now: datetime, outcome: BuildOutcome | None = None) -> PlanView:
    entries = composition(state, ctx)
    planned = {e.code for e in entries}
    slots = slot_keys(ctx.req.slots)
    courses: list[PlanCourse] = []
    issues: list[PlanIssue] = []

    for e in entries:
        course = ctx.courses.get(e.code)
        status, reason = _status(e, ctx, planned, bool(course and bundles(course)))
        courses.append(PlanCourse(code=e.code, title=e.title, credits=e.credits, source=e.source,
                                  status=status, reason=reason, slot=e.slot))
        if status == "locked":
            issues.append(_issue("not_eligible", e.code, reason))
        elif status == "prereq_unknown":
            issues.append(_issue("prereq_unknown", e.code, reason))
        elif status == "no_sections":
            issues.append(_issue("no_sections", e.code, f"{e.code} has no sections to build a timetable from"))
        if e.source == "registered" and e.code not in state.registered:
            issues.append(_issue("registered_section_unknown", e.code,
                                 f"BYTAN does not know which {e.code} section you are in, so clashes with it are not checked"))

    plan_slots = []
    for key, row in slots.items():
        choice = slot_choice(state, key, row)
        skipped = key in state.skipped_slots
        plan_slots.append(PlanSlot(code=key, group=row.slot_group, credits=row.credits, choice=choice,
                                   choice_from=None if not choice else "plan" if key in state.slot_choices else "portal",
                                   skipped=skipped))
        if not choice and skipped:
            issues.append(_issue("slot_skipped", key, f"{key} is left empty on purpose"))
        elif not choice:
            issues.append(_issue("slot_unchosen", key, f"No course chosen for {row.slot_group or key}"))
            if ctx.elective_options.get(key) is None:
                issues.append(_issue("electives_unavailable", key, f"The options for {key} did not load"))

    for code in state.excluded:
        if any(r.code == code for r in ctx.req.mandatory):
            issues.append(_issue("mandatory_excluded", code, f"Mandatory course {code} is removed from the plan"))

    credits = sum(e.credits for e in entries)
    if credits > ctx.credit_limit:
        issues.append(_issue("over_credit_limit", None,
                             f"{credits} credits is above the guide of {ctx.credit_limit}; this is a warning, not a block"))

    timetable = describe(state.timetable.section_ids, state, ctx) if ctx.live else None
    unplaced = []
    search_complete = True
    if ctx.live:
        if outcome is None:
            outcome = build_v2(plan_courses(state, ctx), state.preferences, registered=state.registered,
                               pins=set(state.pins), current=state.timetable.section_ids, mode="repair", limit=1,
                               diagnose=False)
        placed = {m.course_code for m in timetable.meetings} if timetable else set()
        unplaced = [u for u in outcome.unplaced if u.code not in placed]
        search_complete = outcome.search_complete
        for u in unplaced:
            if u.reason != "no_sections":
                issues.append(_issue("unplaced", u.code, f"{u.code} does not fit the timetable ({u.reason})"))
        if timetable:
            index = {s.id: s for c in ctx.courses.values() for s in c.sections}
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

    stage = _stage(plan_slots, state)
    view = PlanView(
        term=ctx.term, seats_checked_at=ctx.seats_checked_at, credits=credits, credit_limit=ctx.credit_limit,
        courses=courses, slots=plan_slots, candidates=_candidates(ctx, planned), excluded=list(state.excluded),
        preferences=state.preferences, interests=state.interests, timetable=timetable, unplaced=unplaced,
        search_complete=search_complete, alternatives=state.alternatives, issues=issues, stage=stage,
        next_actions=[], repair=state.repair, final=state.final, version=state.version,
    )
    view.next_actions = next_actions(view)
    return view


def _stage(slots: list[PlanSlot], state: PlanState) -> str:
    if any(not s.choice and not s.skipped for s in slots):
        return "courses"
    if state.final and not state.final.outdated:
        return "final"
    return "timetable"


def _candidates(ctx: PlanContext, planned: set[str]) -> list[PlanCandidate]:
    req, out = ctx.req, []
    for kind, rows in (("retake", req.retakes), ("debt", req.debts), ("earlier", req.earlier),
                       ("ahead", req.ahead), ("elective", req.electives)):
        for r in rows:
            if r.code in planned or r.is_slot and kind not in ("debt", "earlier"):
                continue
            out.append(PlanCandidate(code=r.code, title=r.title, credits=r.credits, kind=kind, semester=r.semester,
                                     check_in_portal=kind in ("retake", "debt") and not r.choosable))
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

