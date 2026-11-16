"""'Done': from the plan to the registration checklist (spec §4.9, §6.5).

The caller refreshes seats first (forced, §5.3) and passes that data in `ctx`; this module decides.
"""

from __future__ import annotations

from datetime import datetime

from bytan.domain.plan import (
    BLOCKING,
    PlanContext,
    _check_term,
    _index,
    build_view,
    checklist_row,
    gone_row,
    order_rows,
    plan_courses,
)
from bytan.domain.state import PlanState
from bytan.domain.timetable import backups, propose_repair
from bytan.schemas import FinalizeResult, FinalSnapshot, PlanIssue, Section

# Finalizing again is the answer to an outdated checklist. A full or vanished section reaches the warnings
# only when no open replacement exists (or the student kept the timetable as it is), and then the student
# confirms it like any other warning.
NOT_CONFIRMED = {"final_outdated"}


def finalize(state: PlanState, ctx: PlanContext, confirmed: bool, now: datetime) -> tuple[PlanState, FinalizeResult]:
    """A preview term cannot be finalized; blocking issues stop it; a full or vanished section stops it with a
    replacement proposal; warnings need confirmation; otherwise the checklist snapshot is saved. Every plan
    course is either in the checklist or named in a warning the student confirmed. Registered sections never
    stop it."""
    _check_term(state, ctx)
    if not ctx.live:
        issue = PlanIssue(code="preview_term", severity="blocking", ref=ctx.term.term_id,
                          message="Sections of this semester are not published yet, so there is nothing to register for")
        return state, FinalizeResult(status="blocked", issues=[issue])
    view = build_view(state, ctx, now)
    blocking = [i for i in view.issues if i.code in BLOCKING]
    if blocking:
        return state, FinalizeResult(status="blocked", issues=blocking)

    previous_rows = {r.section_id: r for r in (state.final.rows if state.final else [])}
    previous = [Section(id=r.section_id, course_code=r.course_code, kind=r.kind, number="", instructor=r.instructor,
                        capacity=0, enrolled=0, seats_left=r.seats_left or 0, slots=r.slots)
                for r in previous_rows.values()]
    courses = plan_courses(state, ctx)
    proposal = propose_repair(state.timetable.section_ids, courses, state.preferences, registered=state.registered,
                              pins=set(state.pins), previous=previous)
    if proposal and proposal.id not in state.repair_dismissed:
        new = state.model_copy(deep=True)
        new.repair = proposal
        return new, FinalizeResult(status="repair_needed", repair=proposal)

    warnings = [i for i in view.issues if i.severity == "warning" and i.code not in NOT_CONFIRMED]
    if warnings and not confirmed:
        return state, FinalizeResult(status="needs_confirmation", issues=warnings)

    index = _index(ctx)
    spare = backups(state.timetable.section_ids, courses, state.preferences, state.registered)
    rows = [checklist_row(index[i], spare.get(i, [])) if i in index else gone_row(i, previous_rows.get(i))
            for i in state.timetable.section_ids]
    rows += [checklist_row(s, [], registered=True) for secs in state.registered.values() for s in secs]
    kept_done = set(state.final.done) if state.final else set()
    ids = {r.section_id for r in rows}
    new = state.model_copy(deep=True)
    new.final = FinalSnapshot(rows=order_rows(rows), seats_at=now,
                              done=sorted(kept_done & ids), outdated=False)
    new.repair = None
    new.repair_dismissed = []
    new.version += 1
    return new, FinalizeResult(status="done", issues=warnings, final=new.final)


def set_done(state: PlanState, done: list[str]) -> PlanState:
    """Ticks are a view change: no history step, no version bump, nothing outdated (§4.4)."""
    if not state.final:
        return state
    new = state.model_copy(deep=True)
    ids = {r.section_id for r in new.final.rows}
    new.final.done = [d for d in dict.fromkeys(done) if d in ids]
    return new


def check_seats(state: PlanState, ctx: PlanContext) -> PlanState:
    """After a forced seat refresh: offer a replacement for a section that filled up or vanished, or drop an
    offer that no longer applies. Nothing is applied here, and a declined proposal is not offered again."""
    _check_term(state, ctx)
    if not ctx.live:
        return state
    previous = [Section(id=r.section_id, course_code=r.course_code, kind=r.kind, number="", instructor=r.instructor,
                        capacity=0, enrolled=0, seats_left=r.seats_left or 0, slots=r.slots)
                for r in (state.final.rows if state.final else [])]
    proposal = propose_repair(state.timetable.section_ids, plan_courses(state, ctx), state.preferences,
                              registered=state.registered, pins=set(state.pins), previous=previous)
    if proposal and proposal.id in state.repair_dismissed:
        proposal = None
    if proposal == state.repair:
        return state
    new = state.model_copy(deep=True)
    new.repair = proposal
    return new
