"""The plan service: one entry point for the REST routes and the assistant's tools (spec §7.2).

It loads the curriculum data, reads the stored plan, lets the pure domain decide, and stores the result. The
domain never sees the database; this module never decides a rule.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Literal, Protocol

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from bytan.admin_catalog import Overrides, apply_metadata, demo_data_enabled, metadata_overrides, registration_open
from bytan.catalog import Student, demo_student
from bytan.config import settings
from bytan.db import Account, ChatPlanHistoryRow, ChatPlanRow, ChatRow, SemesterPlanHistoryRow, SemesterPlanRow
from bytan.domain import timetable as timetable_module
from bytan.domain.checklist import check_seats, finalize, set_done
from bytan.domain.plan import (
    HISTORY_LIMIT,
    Actor,
    HistoryStep,
    PlanContext,
    apply_ops,
    apply_repair,
    build_view,
    composition,
    course_facts,
    course_sections,
    elective_view,
    from_v1,
    make_alternatives,
    normalize_time,
    rebuild,
    record,
    select_alternative,
    sync_registered,
    undo,
)
from bytan.domain.state import PlanState
from bytan.domain.term import list_terms, make_term, normalize_slot_rows, requirements
from bytan.schemas import (
    Course,
    CurriculumRow,
    ElectiveOption,
    CourseFacts,
    CourseSections,
    ElectiveOptionsView,
    FinalizeResponse,
    OpResult,
    PlanDiff,
    PlanOp,
    PlanOpsResult,
    PlanView,
    Preferences,
    SeatChange,
    SeatRefresh,
    StepItem,
    TermList,
)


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
    sections_unavailable: frozenset[str]


# Loads the account's curriculum data; `refresh=True` forces seats and the course list past every cache.
CurriculumLoader = Callable[[bool], CurriculumData]


class PlanError(Exception):
    """A request the service refuses. `view` is the fresh plan on a version conflict."""

    def __init__(self, status: int, error: str, message: str, view: PlanView | None = None):
        super().__init__(message)
        self.status, self.error, self.message, self.view = status, error, message, view


def semester_of(term_id: str) -> int:
    match = re.fullmatch(r"s(\d{1,2})", term_id or "")
    if not match or not 1 <= int(match.group(1)) <= 12:
        raise ValueError(f"'{term_id}' is not a term id (expected s1..s12)")
    return int(match.group(1))


def student_from(data: CurriculumData, account, *, demo: bool = False) -> Student:
    """The Student the rules need, built from the curriculum rows: a transcript of results (passed or failed;
    'IP' is not a result) and the codes taken right now."""
    rows = normalize_slot_rows(data.rows, data.courses)
    transcript = [{"code": r.code, "grade": r.grade, "passed": r.passed, "credits": r.credits}
                  for r in rows if r.grade and not r.in_progress and r.grade.strip().upper() != "IP"]
    seed = demo_student() if demo else None
    year = seed["year"] if seed else account.year
    credit_limit = seed["credit_limit"] if seed else account.credit_limit
    return Student(program=data.program or account.program, year=year, credit_limit=credit_limit,
                   transcript=transcript, in_progress=sorted({r.code for r in rows if r.in_progress}))


def _source(account) -> str:
    return "sdu" if getattr(account, "source", "") == "sdu" else "demo"


def context_from(data: CurriculumData, account, term_id: str, *,
                 overrides: Overrides | None = None, window_open: bool = True,
                 source: Literal["sdu", "demo"] | None = None, demo: bool = False) -> PlanContext:
    """The domain context of one term: its Term (mode is per term), the requirements of that semester, the
    student and the data the plan is read against. `account` supplies the credit guide and the program."""
    semester = semester_of(term_id)
    today = data.today or date.today()
    student = student_from(data, account, demo=demo)
    rows = normalize_slot_rows(data.rows, data.courses)
    term = make_term(semester, rows, today, source or _source(account), window_open=window_open)
    courses, options = data.courses, data.elective_options
    if overrides:
        rows = [apply_metadata(row, overrides) for row in rows]
        courses = {code: apply_metadata(course, overrides) for code, course in courses.items()}
        options = {key: [apply_metadata(o, overrides) for o in group] if group is not None else None
                   for key, group in options.items()}
    return PlanContext(
        term=term, req=requirements(rows, semester, student.transcript), rows=rows, courses=courses,
        student=student, credit_limit=student.credit_limit, elective_options=options,
        seats_checked_at=data.seats_checked_at, today=today,
    )


def _preference_params(op) -> dict[str, str]:
    """The wishes a set_preferences op names, one key each, so the history can say which one changed."""
    params: dict[str, str] = {}
    if op.free_days is not None:
        params["free_days"] = ",".join(f"{f.day}:hard" if f.hard else f.day for f in op.free_days)
    for key in ("earliest_start", "latest_end"):
        pref = getattr(op, key)
        if pref is not None:
            params[key] = normalize_time(pref.time) or pref.time
            if pref.hard:
                params[f"{key}_hard"] = "true"
    if op.day_windows is not None:
        params["day_windows"] = ",".join(_window_text(w) for w in op.day_windows)
    if op.minimize_gaps is not None:
        params["minimize_gaps"] = str(op.minimize_gaps).lower()
    for key in ("avoid_instructors", "prefer_instructors", "interests"):
        value = getattr(op, key)
        if value is not None:
            params[key] = ",".join(value)
    if op.clear:
        params["clear"] = ",".join(op.clear)
    return params


def _window_text(w) -> str:
    """'mon:08:30-14:00' with ':hard' and '+early' when set; an open end is left empty."""
    lo, hi = (normalize_time(t) or t if t else "" for t in (w.earliest_start, w.latest_end))
    return f"{w.day}:{lo}-{hi}" + (":hard" if w.hard else "") + (f"+{w.bias}" if w.bias else "")


def _repair_params(proposal_id: str, proposal) -> dict[str, str]:
    """The sections a replacement proposal swaps: the ones it takes out and the ones it puts in."""
    params = {"proposal": proposal_id}
    if proposal is not None and proposal.id == proposal_id:
        params["replaced"] = ",".join(proposal.replaced)
        params["with"] = ",".join(sorted({s for new in proposal.replaced.values() for s in new}))
    return params


def describe_op(op: PlanOp, state: PlanState | None = None) -> StepItem:
    """One change of a history step, as a code the UI localises. `state` is the plan before the op: a repair
    names its sections from the proposal held there."""
    name = op.op
    if name in ("add", "restore", "remove", "set_registered"):
        return StepItem(code=name, params={"code": op.code})
    if name == "choose_elective":
        return StepItem(code=name, params={"slot": op.slot, "code": op.code})
    if name in ("clear_elective", "skip_slot", "unskip_slot"):
        return StepItem(code=name, params={"slot": op.slot})
    if name in ("pin", "unpin"):
        return StepItem(code=name, params={"section": op.section_id})
    if name == "set_preferences":
        return StepItem(code=name, params=_preference_params(op))
    if name == "dismiss_repair":
        return StepItem(code=name, params=_repair_params(op.proposal_id, state.repair if state else None))
    return StepItem(code=name)


@dataclass
class _Open:
    """A plan read for one request: its row, the context it is read against, the state and the history."""

    row: SemesterPlanRow | ChatPlanRow
    ctx: PlanContext
    state: PlanState
    history: list[HistoryStep]
    demo: bool = False


class PlanService:
    def __init__(self, db: Session, account: Account, load: CurriculumLoader,
                 clock: Callable[[], datetime] = lambda: datetime.now(UTC), *,
                 chat_id: str | None = None, demo_override: bool | None = None):
        self.db, self.account, self._load, self._clock = db, account, load, clock
        self.chat_id = chat_id
        self._history_table = ChatPlanHistoryRow if chat_id is not None else SemesterPlanHistoryRow
        self._demo = (account.source == "sdu" and demo_data_enabled(db)) if demo_override is None else demo_override
        self._source_kind: Literal["sdu", "demo"] = "demo" if (self._demo or account.source != "sdu") else "sdu"

    # ---------- reading ----------

    def terms(self) -> TermList:
        data = self._load(False)
        return list_terms(data.rows, data.today or date.today(), self._source_kind, window_open=registration_open(self.db))

    def view(self, term_id: str) -> PlanView:
        view, _ = self.view_with_context(term_id)
        return view

    def view_with_context(self, term_id: str) -> tuple[PlanView, PlanContext]:
        """The plan view and the context it was built against, from one read of the plan."""
        opened = self._open(term_id)
        self.db.commit()
        return build_view(opened.state, opened.ctx, self._clock(), history=opened.history), opened.ctx

    def electives(self, term_id: str, slot: str) -> ElectiveOptionsView:
        opened = self._open(term_id)
        self.db.commit()
        result = elective_view(opened.state, opened.ctx, slot)
        if result is None:
            raise PlanError(404, "not_found", f"There is no slot {slot} with options in this semester")
        return result

    def context(self, term_id: str) -> PlanContext:
        """The domain context a request reads this term's plan against (curriculum, student, courses), for
        callers that need a rule outside the plan view. It does not change the plan."""
        opened = self._open(term_id)
        self.db.commit()
        return opened.ctx

    def course(self, term_id: str, code: str) -> CourseFacts:
        result = self.courses(term_id, [code])[code]
        if result is None:
            raise PlanError(404, "not_found", f"There is no course {code.upper()} in the data")
        return result

    def courses(self, term_id: str, codes: list[str]) -> dict[str, CourseFacts | None]:
        """`course` for several codes against one read of the plan; None for a code the data does not know."""
        opened = self._open(term_id)
        self.db.commit()
        return {code: course_facts(opened.state, opened.ctx, code) for code in codes}

    def sections(self, term_id: str, code: str) -> CourseSections:
        opened = self._open(term_id)
        self.db.commit()
        result = course_sections(opened.state, opened.ctx, code)
        if result is None:
            raise PlanError(404, "not_found", f"There is no course {code.upper()} in the data")
        return result

    # ---------- changing ----------

    def apply(self, term_id: str, ops: list[PlanOp], actor: Actor, expected_version: int,
              turn_id: str | None = None) -> PlanOpsResult:
        opened = self._open(term_id)
        self._expect(opened, expected_version)
        now, before = self._clock(), opened.state
        out = apply_ops(opened.state, ops, opened.ctx, actor, now)
        history = opened.history
        if out.changed:
            if out.plan_changed:
                applied = [describe_op(op, before) for op, r in zip(ops, out.results, strict=True) if r.status == "applied"]
                history = record(history, opened.state, turn_id or uuid.uuid4().hex, actor, applied)
            self._save(opened, out.state, history)
            if (self.chat_id is None and not opened.demo
                    and any(r.status == "applied" and r.op == "set_preferences" for r in out.results)):
                self._remember_preferences(out.state)
        self.db.commit()
        view = build_view(out.state, opened.ctx, now, out.build, history)
        return PlanOpsResult(view=view, results=out.results, diff=_diff(before, out.state, opened.ctx))

    def preview(self, term_id: str, ops: list[PlanOp], actor: Actor) -> PlanOpsResult:
        """What `apply` would answer, on a copy: no version, no history step, nothing stored."""
        opened = self._open(term_id)
        now, before = self._clock(), opened.state
        out = apply_ops(before, ops, opened.ctx, actor, now)
        result = PlanOpsResult(view=build_view(out.state, opened.ctx, now, out.build, opened.history),
                               results=out.results, diff=_diff(before, out.state, opened.ctx))
        self.db.rollback()  # what opening synced (a first plan row, registered courses) is stored by the next real read
        return result

    def alternatives(self, term_id: str) -> PlanView:
        opened = self._open(term_id)
        new, outcome = make_alternatives(opened.state, opened.ctx)
        if new is not opened.state:
            self._save(opened, new, opened.history)
        self.db.commit()
        return build_view(new, opened.ctx, self._clock(), outcome, opened.history)

    def select(self, term_id: str, alternative_id: str, expected_version: int | None = None,
               turn_id: str | None = None, actor: Actor = "student") -> PlanOpsResult:
        opened = self._open(term_id)
        self._expect(opened, expected_version)
        new, result = select_alternative(opened.state, alternative_id, opened.ctx, self._clock())
        return self._step(opened, new, result, turn_id, actor, StepItem(code="select_alternative", params={"id": alternative_id}))

    def apply_repair(self, term_id: str, proposal_id: str, expected_version: int | None = None,
                     turn_id: str | None = None, actor: Actor = "student") -> PlanOpsResult:
        opened = self._open(term_id)
        self._expect(opened, expected_version)
        proposal = opened.state.repair
        new, result = apply_repair(opened.state, proposal_id, opened.ctx, self._clock())
        return self._step(opened, new, result, turn_id, actor,
                          StepItem(code="apply_repair", params=_repair_params(proposal_id, proposal)))

    def refresh_seats(self, term_id: str) -> SeatRefresh:
        """Seats and the course list past every cache; offers a replacement for a section that filled up, and
        says which seat counts moved (against what the cache held just before)."""
        earlier = {s.id: s.seats_left for c in self._load(False).courses.values() for s in c.sections}
        opened = self._open(term_id, refresh=True)
        new = check_seats(opened.state, opened.ctx)
        if new is not opened.state:
            self._save(opened, new, opened.history)
        self.db.commit()
        planned = {e.code for e in composition(new, opened.ctx)}
        changed = [SeatChange(section_id=s.id, seats_before=earlier[s.id], seats_after=s.seats_left)
                   for code in sorted(planned) if code in opened.ctx.courses
                   for s in opened.ctx.courses[code].sections if s.id in earlier and earlier[s.id] != s.seats_left]
        return SeatRefresh(view=build_view(new, opened.ctx, self._clock(), history=opened.history), changed=changed)

    def finalize(self, term_id: str, confirmed: bool, expected_version: int | None = None) -> FinalizeResponse:
        opened = self._open(term_id, refresh=True)
        self._expect(opened, expected_version)
        now = self._clock()
        new, result = finalize(opened.state, opened.ctx, confirmed, now)
        if new is not opened.state:
            self._save(opened, new, opened.history)
        self.db.commit()
        return FinalizeResponse(result=result, view=build_view(new, opened.ctx, now, history=opened.history))

    def undo(self, term_id: str, actor: Actor = "student") -> PlanOpsResult:
        """Back one step. `actor` is who asks; undoing writes no history step, so it changes nothing here."""
        opened = self._open(term_id)
        undone = undo(opened.state, opened.history)
        if undone is None:
            raise PlanError(409, "nothing_to_undo", "There is nothing to undo")
        restored, history = undone
        before = opened.state
        self._save(opened, restored, history)
        self.db.commit()
        view = build_view(restored, opened.ctx, self._clock(), history=history)
        return PlanOpsResult(view=view, results=[], diff=_diff(before, restored, opened.ctx))

    def set_checklist(self, term_id: str, done: list[str]) -> PlanView:
        """Ticks are a change of view: no history step and no new version (§4.4)."""
        opened = self._open(term_id)
        new = set_done(opened.state, done) if opened.ctx.live else opened.state
        if new is not opened.state:
            self._save(opened, new, opened.history)
        self.db.commit()
        return build_view(new, opened.ctx, self._clock(), history=opened.history)

    # ---------- storage ----------

    def _open(self, term_id: str, refresh: bool = False) -> _Open:
        try:
            semester_of(term_id)
        except ValueError as error:
            raise PlanError(404, "unknown_term", str(error)) from error
        data = self._load(refresh)
        demo = self._demo
        source = self._source_kind
        listed = list_terms(data.rows, data.today or date.today(), source)
        if term_id not in {t.term_id for t in listed.terms}:
            raise PlanError(404, "unknown_term", f"{term_id} is not a semester you can plan now")
        ctx = context_from(data, self.account, term_id, overrides=metadata_overrides(self.db, data.courses),
                           window_open=registration_open(self.db), source=source, demo=demo)
        now = self._clock()
        row = self._row(term_id)
        if row is None:
            state = PlanState(term_id=term_id)
            if self.chat_id is None and not demo:
                state.preferences = from_v1(Preferences.model_validate(self.account.preferences or {}))
            rebuild(state, ctx, now)
            row = self._create(state)
        state = PlanState.model_validate(row.state)
        history = self._history(row)
        opened = _Open(row, ctx, state, history, demo=demo)
        # What the portal says comes first: a course that turned 'IP' joins `registered` (a fact, no history step),
        # and a plan opened as a preview gets its timetable once its sections exist.
        synced = sync_registered(state, ctx, now)
        if ctx.live and synced.timetable.built_at is None:
            synced = synced.model_copy(deep=True)
            rebuild(synced, ctx, now)
            synced.version += 1
        if synced is not state:
            self._save(opened, synced, history)
            opened.state = synced
        return opened

    def _row(self, term_id: str) -> SemesterPlanRow | ChatPlanRow | None:
        if self.chat_id is not None:
            return self.db.scalars(select(ChatPlanRow).where(
                ChatPlanRow.chat_id == self.chat_id, ChatPlanRow.term_id == term_id,
                ChatPlanRow.demo.is_(self._demo)).with_for_update()).first()
        return self.db.scalars(select(SemesterPlanRow).where(
            SemesterPlanRow.account_id == self.account.id, SemesterPlanRow.term_id == term_id,
            SemesterPlanRow.demo.is_(self._demo)).with_for_update()).first()

    def _create(self, state: PlanState) -> SemesterPlanRow | ChatPlanRow:
        data = dict(term_id=state.term_id, demo=self._demo, state=state.model_dump(mode="json"), version=state.version)
        row = (ChatPlanRow(chat_id=self.chat_id, **data) if self.chat_id is not None
               else SemesterPlanRow(account_id=self.account.id, **data))
        self.db.add(row)
        try:
            self.db.flush()
        except IntegrityError:  # another request created it first: use theirs
            self.db.rollback()
            existing = self._row(state.term_id)
            if existing is None:
                if self.chat_id is not None and self.db.scalar(select(ChatRow.id).where(ChatRow.id == self.chat_id)) is None:
                    raise PlanError(404, "not_found", "Chat not found.") from None
                raise
            return existing
        return row

    def _history(self, row: SemesterPlanRow | ChatPlanRow) -> list[HistoryStep]:
        table = self._history_table
        rows = self.db.scalars(select(table).where(table.plan_id == row.id).order_by(table.id)).all()
        return [HistoryStep(turn_id=r.turn_id, actor=r.actor, state=PlanState.model_validate(r.state),
                            summary=[StepItem.model_validate(x) if isinstance(x, dict)
                                     else StepItem(code="note", params={"text": str(x)}) for x in r.summary or []])
                for r in rows]

    def _save(self, opened: _Open, state: PlanState, history: list[HistoryStep]) -> None:
        row = opened.row
        row.state, row.version, row.updated_at = state.model_dump(mode="json"), state.version, self._clock()
        if history != opened.history:
            table = self._history_table
            for old in self.db.scalars(select(table).where(table.plan_id == row.id)):
                self.db.delete(old)
            self.db.flush()
            for step in history[-HISTORY_LIMIT:]:
                self.db.add(table(plan_id=row.id, turn_id=step.turn_id, version=step.state.version,
                                  state=step.state.model_dump(mode="json"), actor=step.actor,
                                  summary=[i.model_dump(mode="json") for i in step.summary]))
        opened.state, opened.history = state, history
        self.db.flush()

    def _step(self, opened: _Open, new: PlanState, result: OpResult, turn_id: str | None, actor: Actor,
              summary: StepItem) -> PlanOpsResult:
        history, before = opened.history, opened.state
        if result.status == "applied":
            history = record(history, before, turn_id or uuid.uuid4().hex, actor, summary)
            self._save(opened, new, history)
        self.db.commit()
        view = build_view(new, opened.ctx, self._clock(), history=history)
        return PlanOpsResult(view=view, results=[result], diff=_diff(before, new, opened.ctx))

    def _expect(self, opened: _Open, expected: int | None) -> None:
        if expected is not None and expected != opened.state.version:
            self.db.commit()  # keep what the open itself synced
            view = build_view(opened.state, opened.ctx, self._clock(), history=opened.history)
            raise PlanError(409, "version_conflict", "The plan changed; here is the current one", view)

    def _remember_preferences(self, state: PlanState) -> None:
        """The plan's wishes are the defaults for the next plan, in the account's v1 shape (§4.6)."""
        prefs = state.preferences
        self.account.preferences = Preferences(
            earliest_start=prefs.earliest_start.time if prefs.earliest_start else None,
            free_days=[f.day for f in prefs.free_days]).model_dump(mode="json")


def _diff(before: PlanState, after: PlanState, ctx: PlanContext) -> PlanDiff:
    old, new = composition(before, ctx), composition(after, ctx)
    old_codes, new_codes = {e.code for e in old}, {e.code for e in new}
    old_ids, new_ids = set(before.timetable.section_ids), set(after.timetable.section_ids)
    return PlanDiff(courses_added=sorted(new_codes - old_codes), courses_removed=sorted(old_codes - new_codes),
                    sections_added=sorted(new_ids - old_ids), sections_removed=sorted(old_ids - new_ids),
                    credits_before=sum(e.credits for e in old), credits_after=sum(e.credits for e in new))


# The search limit is a setting; the domain reads its module default at call time.
timetable_module.NODE_CAP = settings().planner_node_cap
