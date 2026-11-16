"""Tests for the review of #133 (B1, R1-R10, S2-S7) and the spec decisions of 2026-11-15."""

import pytest
from pydantic import ValidationError

from bytan.domain.checklist import finalize, set_done
from bytan.domain.conflicts import find_conflicts
from bytan.domain.electives import tags_for
from bytan.domain.plan import (
    apply_ops,
    apply_repair,
    build_view,
    elective_view,
    rebuild,
    record,
    sync_registered,
    undo,
)
from bytan.domain.timetable import build_v2, propose_repair
from bytan.schemas import (
    AddOp,
    ChooseElectiveOp,
    ClearElectiveOp,
    DismissRepairOp,
    ElectiveOption,
    FreeDayPref,
    OpResult,
    PinOp,
    PlanPreferences,
    SetPreferencesOp,
    SetRegisteredOp,
    SkipSlotOp,
    TimePref,
)
from tests.planner_data import (
    NOW,
    OPTIONS,
    context,
    course,
    fresh_state,
    graded_history,
    row,
    sec,
    sem5_courses,
    sem5_rows,
)


def run(state, ctx, *ops, actor="student"):
    return apply_ops(state, list(ops), ctx, actor, NOW)


def issue_codes(view):
    return [i.code for i in view.issues]


def as_ip(rows, *codes):
    return [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code in codes else r
            for r in rows]


def two_courses(a, b):
    rows = graded_history() + [row("AAA", 5, choosable=True), row("BBB", 5, choosable=True)]
    return rows, {"AAA": course("AAA", *a, links=False), "BBB": course("BBB", *b, links=False)}


# ---------- B1: 'done' never loses a plan course ----------

def test_done_names_every_plan_course_when_the_stored_timetable_is_empty():
    ctx = context(rows=sem5_rows(selected="INF372"))
    state = fresh_state()  # first open of a live plan: nothing built yet
    view = build_view(state, ctx, NOW)
    assert {u.code: u.reason for u in view.unplaced} == {"INF351": "not_built", "MAT351": "not_built", "INF372": "not_built"}
    assert [i.ref for i in view.issues if i.code == "unplaced"] == ["INF351", "MAT351", "INF372"]
    asked = finalize(state, ctx, confirmed=False, now=NOW)[1]
    assert asked.status == "needs_confirmation"
    assert {i.ref for i in asked.issues if i.code == "unplaced"} == {"INF351", "MAT351", "INF372"}
    done = finalize(state, ctx, confirmed=True, now=NOW)[1]
    assert done.status == "done" and {i.ref for i in done.issues if i.code == "unplaced"} == {"INF351", "MAT351", "INF372"}


def test_done_asks_about_a_course_whose_sections_came_back_after_the_last_rebuild():
    gone = sem5_courses() | {"INF372": course("INF372", title="Web Development", kind="elective")}
    state = run(fresh_state(), context(courses=gone), ChooseElectiveOp(slot="INF3XX", code="INF372")).state
    assert not any(i.startswith("INF372") for i in state.timetable.section_ids)
    back = context()  # the 502 is over; the stored timetable still lacks INF372
    view = build_view(state, back, NOW)
    assert [(u.code, u.reason) for u in view.unplaced] == [("INF372", "not_built")]
    assert finalize(state, back, confirmed=False, now=NOW)[1].status == "needs_confirmation"


def test_a_plan_course_without_sections_is_named_whatever_its_eligibility_verdict():
    courses = sem5_courses() | {"INF390": course("INF390", known=False, title="Special Topics", kind="elective")}
    ctx = context(courses=courses)
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF390")).state
    view = build_view(state, ctx, NOW)
    assert next(c for c in view.courses if c.code == "INF390").status == "prereq_unknown"
    assert [i.severity for i in view.issues if i.code == "no_sections"] == ["warning"]
    result = finalize(state, ctx, confirmed=False, now=NOW)[1]
    assert result.status == "needs_confirmation" and "no_sections" in [i.code for i in result.issues]


def test_a_preview_term_cannot_be_finalized():
    ctx = context(semester=6, rows=sem5_rows() + [row("INF361", 6)])
    state, result = finalize(fresh_state("s6"), ctx, confirmed=True, now=NOW)
    assert result.status == "blocked" and [i.code for i in result.issues] == ["preview_term"]
    assert state.final is None


def test_done_when_a_plan_course_is_absent_from_the_stored_timetable():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state.timetable.section_ids = [i for i in state.timetable.section_ids if not i.startswith("MAT351")]
    asked = finalize(state, ctx, confirmed=False, now=NOW)[1]
    assert asked.status == "needs_confirmation"
    assert [i.ref for i in asked.issues if i.code == "unplaced"] == ["MAT351"]
    done = finalize(state, ctx, confirmed=True, now=NOW)[1]
    assert not any(r.course_code == "MAT351" for r in done.final.rows)
    assert "unplaced" in [i.code for i in done.issues]  # named, so the student confirmed the gap


def test_a_vanished_section_keeps_its_checklist_row_marked_gone():
    rows = graded_history() + [row("YYY", 5, choosable=True)]
    yyy = course("YYY", sec("YYY-01N", "lecture", 5, ("wed", "08:30", "09:20"), children=["YYY-01P", "YYY-02P"]),
                 sec("YYY-01P", "practice", 5, ("thu", "08:30", "09:20")),
                 sec("YYY-02P", "practice", 5, ("thu", "13:30", "14:20")))
    state = run(fresh_state(), context(rows=rows, courses={"YYY": yyy}, options={}), PinOp(section_id="YYY-01P")).state
    gone = yyy.model_copy(deep=True)
    gone.sections = [s for s in gone.sections if s.id != "YYY-01P"]
    gone.sections[0].children = ["YYY-02P"]
    after = context(rows=rows, courses={"YYY": gone}, options={})
    state, result = finalize(state, after, confirmed=True, now=NOW)
    assert result.status == "repair_needed"
    # 'Keep as it is': the proposal goes away and 'done' asks about the vanished section instead of proposing again.
    kept = run(state, after, DismissRepairOp(proposal_id=result.repair.id))
    assert kept.results[0].status == "applied" and kept.state.repair is None and kept.plan_changed is False
    assert kept.state.version == state.version + 1 and kept.state.timetable.section_ids == ["YYY-01N", "YYY-01P"]
    asked = finalize(kept.state, after, confirmed=False, now=NOW)[1]
    assert asked.status == "needs_confirmation" and "section_gone" in [i.code for i in asked.issues]
    state, done = finalize(kept.state, after, confirmed=True, now=NOW)
    assert done.status == "done"
    vanished = next(r for r in done.final.rows if r.section_id == "YYY-01P")
    assert (vanished.gone, vanished.kind, vanished.seats_left, vanished.backups) == (True, "practice", None, [])
    assert done.final.rows[0] is vanished or done.final.rows[0].gone  # the gap is shown first
    assert apply_ops(kept.state, [DismissRepairOp(proposal_id="r-x")], after, "student", NOW).results[0].reason == "unknown_proposal"


# ---------- R2-R4 ----------

def test_the_view_carries_pins_diagnostics_and_the_rest_of_the_pane_fields():
    ctx = context()
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF372"),
              SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)]), PinOp(section_id="INF351-01N"))
    view = build_view(out.state, ctx, NOW)  # no outcome handed over: diagnostics are derived on read
    assert view.pins == ["INF351-01N"]
    assert [u.code for u in view.unplaced] == ["INF372"] and view.diagnostics.relaxations[0].kind == "free_day"
    assert view.can_undo is False and view.last_step is None
    removed = run(out.state, ctx, *[__import__("bytan.schemas", fromlist=["RemoveOp"]).RemoveOp(code="MAT351")]).state
    view = build_view(removed, ctx, NOW, history=record([], out.state, "t", "student", "-MAT351"))
    assert [(e.code, e.title, e.credits, e.source) for e in view.excluded] == [("MAT351", "MAT351", 5, "mandatory")]
    assert view.can_undo and (view.last_step.actor, view.last_step.summary) == ("student", "-MAT351")
    ok = build_view(fresh_state(), context(rows=sem5_rows(selected="INF372")), NOW)
    assert ok.diagnostics is None and ok.registered == {}


def test_set_preferences_with_unchanged_values_is_unchanged():
    ctx = context()
    first = run(fresh_state(), ctx, SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)], interests=["ai_ml"]))
    assert first.results[0].status == "applied"
    again = run(first.state, ctx, SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)], interests=["ai_ml"]))
    assert again.results[0].status == "unchanged" and again.changed is False and again.state.version == first.state.version
    soft = run(first.state, ctx, SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=False)]))
    assert soft.results[0].status == "applied"  # hard -> soft is a change


def test_skipping_a_filled_slot_clears_the_choice_its_credits_and_its_sections():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"), PinOp(section_id="INF361-02P")).state
    assert any(i.startswith("INF361") for i in state.timetable.section_ids)
    out = run(state, ctx, SkipSlotOp(slot="INF3XX"))
    assert out.results[0].status == "applied"
    view = build_view(out.state, ctx, NOW, out.build)
    assert "INF361" not in [c.code for c in view.courses] and view.credits == 10
    assert not any(i.startswith("INF361") for i in out.state.timetable.section_ids) and out.state.pins == []
    assert out.state.skipped_slots == ["INF3XX"] and view.slots[0].skipped and view.slots[0].choice is None
    assert run(out.state, ctx, SkipSlotOp(slot="INF3XX")).results[0].status == "unchanged"
    # A pick from the portal cart is a choice too.
    portal = context(rows=sem5_rows(selected="INF372"))
    skipped = run(fresh_state(), portal, SkipSlotOp(slot="INF3XX"))
    assert "INF372" not in [c.code for c in build_view(skipped.state, portal, NOW, skipped.build).courses]


# ---------- R5: undo keeps the checklist ----------

def test_undo_after_done_keeps_the_checklist_and_its_ticks_and_marks_it_outdated():
    ctx = context()
    s0 = fresh_state()
    chosen = run(s0, ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    history = record([], s0, "c1", "student", "elective")  # the only step predates the first 'done'
    state, result = finalize(chosen.state, ctx, confirmed=True, now=NOW)
    assert result.status == "done"
    state = set_done(state, ["MAT351-01N"])
    restored, left = undo(state, history)
    assert left == [] and restored.slot_choices == {}
    assert restored.final is not None and restored.final.done == ["MAT351-01N"]
    assert {r.section_id for r in restored.final.rows} == {r.section_id for r in state.final.rows}
    assert restored.final.outdated  # the restored (empty) timetable no longer matches it


def test_undoing_the_step_that_outdated_the_checklist_makes_it_current_again():
    ctx = context()
    before = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    before, _ = finalize(before, ctx, confirmed=True, now=NOW)
    after = run(before, ctx, SetPreferencesOp(interests=["ai_ml"])).state
    assert after.final.outdated
    restored, _ = undo(after, record([], before, "c2", "student", "interests"))
    assert not restored.final.outdated and restored.interests == []


# ---------- R6: slots of other semesters ----------

def _debt_slot_context():
    rows = graded_history() + [row("HUM2XX", 2, kind="elective", slot=True, group="Humanities")] + sem5_rows()[8:]
    courses = sem5_courses() | {"HUM250": course("HUM250", sec("HUM250-01N", "lecture", 9, ("sat", "10:30", "11:20")),
                                                  title="History of Art", kind="elective")}
    options = OPTIONS | {(2, "HUM2XX"): [ElectiveOption(code="HUM250", title="History of Art", credits=3)]}
    return context(rows=rows, courses=courses, options=options)


def test_a_debt_slot_can_be_filled_and_then_belongs_to_the_plan():
    ctx = _debt_slot_context()
    view = build_view(fresh_state(), ctx, NOW)
    debt = next(c for c in view.candidates if c.code == "HUM2XX")
    assert (debt.kind, debt.slot_key, debt.reason_code, debt.params) == ("debt", "HUM2XX@2", "debt_open", {"semester": "2"})
    assert [s.code for s in view.slots] == ["INF3XX"]
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="HUM2XX@2", code="HUM250"))
    assert out.results[0].status == "applied"
    view = build_view(out.state, ctx, NOW, out.build)
    hum = next(c for c in view.courses if c.code == "HUM250")
    assert (hum.source, hum.slot, hum.credits) == ("slot", "HUM2XX@2", 3)
    assert [(s.code, s.semester, s.choice) for s in view.slots] == [("INF3XX", 5, None), ("HUM2XX@2", 2, "HUM250")]
    assert "HUM2XX" not in [c.code for c in view.candidates] and view.next_actions[0] == "choose_elective:INF3XX"
    assert any(i.startswith("HUM250") for i in out.state.timetable.section_ids)
    cleared = run(out.state, ctx, ClearElectiveOp(slot="HUM2XX@2"))
    assert "HUM250" not in [c.code for c in build_view(cleared.state, ctx, NOW, cleared.build).courses]
    assert "HUM2XX@2" not in cleared.state.slot_choices
    assert run(fresh_state(), ctx, SkipSlotOp(slot="HUM2XX@2")).results[0].reason == "unknown_slot"


def test_options_of_two_semesters_that_share_a_slot_code_do_not_overwrite_each_other():
    rows = graded_history() + [row("INF3XX", 3, kind="elective", slot=True, group="Old")] + sem5_rows()[8:]
    options = OPTIONS | {(3, "INF3XX"): [ElectiveOption(code="INF372", title="Web Development", credits=5)]}
    ctx = context(rows=rows, options=options)
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX@3", code="INF361"))
    assert out.results[0].reason == "not_an_option"  # INF361 is an option of semester 5's slot only
    assert run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX@3", code="INF372")).results[0].status == "applied"
    assert run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).results[0].status == "applied"


# ---------- R7: replacing the slot's current choice ----------

def test_an_option_that_sits_where_the_current_choice_sits_still_fits_unchanged():
    rows = graded_history() + [row("AAA", 5, choosable=True),
                               row("INF3XX", 5, kind="elective", slot=True, group="Technical", choosable=True)]
    courses = {
        "AAA": course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20"))),
        "ELA": course("ELA", sec("ELA-01N", "lecture", 9, ("tue", "10:30", "11:20")), title="Option A", kind="elective"),
        "ELB": course("ELB", sec("ELB-01N", "lecture", 9, ("tue", "10:30", "11:20")), title="Option B", kind="elective"),
    }
    options = {(5, "INF3XX"): [ElectiveOption(code="ELA", title="Option A"), ElectiveOption(code="ELB", title="Option B")]}
    ctx = context(rows=rows, courses=courses, options=options)
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="ELA")).state
    assert "ELA-01N" in state.timetable.section_ids
    view = elective_view(state, ctx, "INF3XX")
    facts = {f.code: f for f in view.ranked}
    assert facts["ELB"].fits_unchanged and facts["ELB"].score == 4  # fits_unchanged 3 + seats_open 1, not 1
    assert facts["ELA"].fits_unchanged
    assert elective_view(state, ctx, "NOPE") is None
    assert elective_view(state, context(rows=rows, courses=courses, options={}), "INF3XX") is None


# ---------- R8, R9: syncing registered sections ----------

def test_sync_bumps_the_version_writes_no_history_and_repairs_around_the_registered_section():
    rows, courses = two_courses(
        [sec("AAA-01N", "lecture", 5, ("mon", "10:30", "11:20")), sec("AAA-02N", "lecture", 5, ("tue", "10:30", "11:20"))],
        [sec("BBB-01N", "lecture", 5, ("tue", "10:30", "11:20")), sec("BBB-02N", "lecture", 5, ("wed", "10:30", "11:20"))])
    ctx = context(rows=rows, courses=courses, options={})
    state = run(fresh_state(), ctx, PinOp(section_id="AAA-02N")).state  # AAA tue, so BBB cannot be tue
    assert state.timetable.section_ids == ["AAA-02N", "BBB-02N"]
    after_ip = context(rows=as_ip(rows, "BBB"), courses=courses, options={})
    synced = sync_registered(state, after_ip, NOW)  # no checklist: BBB's section is the timetable's
    assert [s.id for s in synced.registered["BBB"]] == ["BBB-02N"] and synced.version == state.version + 1
    assert synced.timetable.section_ids == ["AAA-02N"]
    # The student says they are really in BBB-01N (tue), where the pinned AAA-02N is: nothing clashes silently.
    fixed = run(synced, after_ip, SetRegisteredOp(code="BBB", section_ids=["BBB-01N"]))
    view = build_view(fixed.state, after_ip, NOW, fixed.build)
    assert "timetable_conflict" not in issue_codes(view)
    assert [(u.code, u.reason, u.conflicts_with) for u in view.unplaced] == [("AAA", "conflict", ["BBB"])]
    unpinned = run(fixed.state, after_ip, PinOp(section_id="AAA-01N"))  # the newest pin wins: AAA goes to monday
    view = build_view(unpinned.state, after_ip, NOW, unpinned.build)
    assert unpinned.state.timetable.section_ids == ["AAA-01N"] and view.unplaced == []
    assert find_conflicts([s for c in courses.values() for s in c.sections
                           if s.id in {m.section_id for m in view.timetable.meetings}]) == []


def test_sync_from_an_outdated_checklist_never_leaves_a_clash():
    rows = graded_history() + [row("AAA", 5, choosable=True), row("BBB", 5, choosable=True)]
    courses = {
        "AAA": course("AAA", sec("AAA-01N", "lecture", 5, ("mon", "10:30", "11:20")),
                      sec("AAA-02N", "lecture", 5, ("tue", "10:30", "11:20")), links=False),
        "BBB": course("BBB", sec("BBB-01N", "lecture", 5, ("mon", "10:30", "11:20")),
                      sec("BBB-02N", "lecture", 5, ("tue", "10:30", "11:20")),
                      sec("BBB-03N", "lecture", 5, ("wed", "10:30", "11:20")), links=False),
    }
    ctx = context(rows=rows, courses=courses, options={})
    state = rebuild_and_finalize(ctx)
    assert {r.section_id for r in state.final.rows} == {"AAA-01N", "BBB-02N"}
    state = run(state, ctx, PinOp(section_id="BBB-01N")).state  # AAA has to move to tuesday
    assert state.timetable.section_ids == ["AAA-02N", "BBB-01N"] and state.final.outdated
    later = context(rows=as_ip(rows, "AAA"), courses=courses, options={})
    synced = sync_registered(state, later, NOW)
    # The old checklist said AAA-01N (mon), where pinned BBB-01N is; taking it would be a clash nothing clears.
    assert "AAA" not in synced.registered
    view = build_view(synced, later, NOW)
    assert "timetable_conflict" not in issue_codes(view) and "registered_section_unknown" in issue_codes(view)


def test_a_section_from_an_up_to_date_checklist_is_taken_and_the_checklist_stays_current():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    synced = sync_registered(state, context(rows=as_ip(sem5_rows(), "INF351")), NOW)
    assert {s.id for s in synced.registered["INF351"]} == {i for i in state.timetable.section_ids if i.startswith("INF351")}
    assert not synced.final.outdated and synced.version == state.version + 1
    again = sync_registered(synced, context(rows=as_ip(sem5_rows(), "INF351")), NOW)
    assert again is synced  # nothing left to sync


def test_a_section_from_the_timetable_is_taken_when_there_is_no_checklist():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    synced = sync_registered(state, context(rows=as_ip(sem5_rows(), "MAT351")), NOW)
    assert {s.id for s in synced.registered["MAT351"]} == {"MAT351-01N", "MAT351-01P"}


def test_a_repair_never_moves_the_student_off_a_section_of_an_up_to_date_checklist():
    rows = graded_history() + [row("AAA", 5, choosable=True), row("BBB", 5, choosable=True)]
    courses = {
        "AAA": course("AAA", sec("AAA-01N", "lecture", 5, ("tue", "10:30", "11:20")), links=False),
        "BBB": course("BBB", sec("BBB-01N", "lecture", 5, ("mon", "08:30", "09:20")),
                      sec("BBB-02N", "lecture", 5, ("sat", "10:30", "11:20")), links=False),
    }
    ctx = context(rows=rows, courses=courses, options={})
    state = rebuild_and_finalize(ctx)
    assert state.timetable.section_ids == ["AAA-01N", "BBB-01N"] and not state.final.outdated
    # BBB-01N now costs a soft day off and an early start, more than a change costs, so a free rebuild would move it.
    state = state.model_copy(update={"preferences": PlanPreferences(
        free_days=[FreeDayPref(day="mon", hard=False)], earliest_start=TimePref(time="10:30", hard=False))})
    free = build_v2(list(courses.values()), state.preferences, current=state.timetable.section_ids, mode="repair", limit=1)
    assert "BBB-02N" in free.timetables[0].section_ids
    synced = sync_registered(state, context(rows=as_ip(rows, "AAA"), courses=courses, options={}), NOW)
    assert "BBB-01N" in synced.timetable.section_ids and "BBB-02N" not in synced.timetable.section_ids


def rebuild_and_finalize(ctx):
    state = fresh_state()
    rebuild(state, ctx, NOW)
    return finalize(state, ctx, confirmed=True, now=NOW)[0]


# ---------- registered courses outside the term (decided 2026-11-15) ----------

def test_a_retake_that_turns_in_progress_counts_as_registered_and_stops_being_a_candidate():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"), AddOp(code="INF271")).state
    assert next(a.source for a in state.added) == "retake"
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    rows = [r.model_copy(update={"grade": "IP", "in_progress": True, "passed": False}) if r.code == "INF271" else r
            for r in sem5_rows()]
    later = context(rows=rows)
    view = build_view(state, later, NOW)
    inf271 = next(c for c in view.courses if c.code == "INF271")
    assert (inf271.source, inf271.status) == ("registered", "registered")
    assert "INF271" not in [c.code for c in view.candidates] and "not_eligible" not in issue_codes(view)
    synced = sync_registered(state, later, NOW)
    assert {s.id for s in synced.registered["INF271"]} == {"INF271-01N", "INF271-01P"}
    assert not synced.final.outdated
    assert [r.registered for r in synced.final.rows if r.course_code == "INF271"] == [True, True]
    view = build_view(synced, later, NOW)
    assert view.registered["INF271"] == ["INF271-01N", "INF271-01P"] and "registered_section_unknown" not in issue_codes(view)
    assert run(synced, later, AddOp(code="INF271")).results[0].reason == "already_in_plan"


def test_a_course_that_leaves_in_progress_goes_back_to_ordinary_rows():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    registered = sync_registered(state, context(rows=as_ip(sem5_rows(), "INF351")), NOW)
    assert "INF351" in registered.registered and all(r.registered for r in registered.final.rows if r.course_code == "INF351")
    registered = set_done(registered, ["INF351-01N", "MAT351-01N"])
    dropped = sync_registered(registered, context(), NOW)  # the student dropped it: the row is choosable again
    assert "INF351" not in dropped.registered and dropped.version == registered.version + 1
    rows = [r for r in dropped.final.rows if r.course_code == "INF351"]
    assert rows and not any(r.registered for r in rows) and all(r.seats_left is not None for r in rows)
    assert {r.section_id for r in rows} <= set(dropped.timetable.section_ids)
    assert not dropped.final.outdated and dropped.final.done == ["INF351-01N", "MAT351-01N"]
    view = build_view(dropped, context(), NOW)
    assert next(c for c in view.courses if c.code == "INF351").source == "mandatory" and view.registered == {}
    assert "timetable_conflict" not in issue_codes(view)


# ---------- R10: a proposal lists everything it changes ----------

def test_a_repair_proposal_lists_the_sections_of_other_courses_it_moves():
    rows, courses = two_courses(
        [sec("AAA-01N", "lecture", 5, ("mon", "10:30", "11:20")), sec("AAA-02N", "lecture", 5, ("tue", "10:30", "11:20"))],
        [sec("BBB-01N", "lecture", 5, ("tue", "10:30", "11:20")), sec("BBB-02N", "lecture", 1, ("wed", "10:30", "11:20"))])
    filled = {k: v.model_copy(deep=True) for k, v in courses.items()}
    filled["AAA"].sections[0].seats_left = 0
    proposal = propose_repair(["AAA-01N", "BBB-01N"], list(filled.values()), PlanPreferences())
    assert proposal.section_ids == ["AAA-02N", "BBB-02N"]
    assert proposal.replaced == {"AAA-01N": ["AAA-02N"], "BBB-01N": ["BBB-02N"]}
    assert proposal.reasons == {"AAA-01N": "full"}  # only the full one has a reason; BBB just has to move


# ---------- pins ----------

def test_the_newest_pin_wins_in_both_directions():
    ctx = context()
    state = run(fresh_state(), ctx, PinOp(section_id="INF351-01N")).state
    state = run(state, ctx, PinOp(section_id="INF351-03P")).state  # not a child of 01N
    assert state.pins == ["INF351-03P"]
    view = build_view(state, ctx, NOW)
    assert view.unplaced == [] and "INF351-02N" in state.timetable.section_ids
    state = run(state, ctx, PinOp(section_id="INF351-02P")).state  # same kind: replaces
    assert state.pins == ["INF351-02P"]
    state = run(state, ctx, PinOp(section_id="INF351-01N")).state  # 02P is a child of 01N: both stay
    assert state.pins == ["INF351-02P", "INF351-01N"]
    assert set(state.timetable.section_ids) >= {"INF351-01N", "INF351-02P"}


# ---------- S2: a search that runs out ----------

def test_a_search_that_runs_out_before_any_timetable_says_so():
    courses = [c for c in sem5_courses().values() if c.code in ("INF351", "MAT351", "INF361")]
    outcome = build_v2(courses, PlanPreferences(), node_cap=1, diagnose=False)
    assert outcome.timetables == [] and outcome.search_complete is False
    assert sorted((u.code, u.reason) for u in outcome.unplaced) == [
        ("INF351", "search_limit"), ("INF361", "search_limit"), ("MAT351", "search_limit")]


# ---------- S3, S5, S6 ----------

def test_tags_do_not_fire_on_substrings_of_other_words():
    assert tags_for("Криптография") == ["security"]
    assert tags_for("География") == []
    assert tags_for("Programming Languages") == []
    assert tags_for("Foreign Language") == ["humanities"]
    assert tags_for("Проектирование баз данных") == ["data"]
    assert tags_for("Управление проектами") == ["business_management"]
    assert tags_for("Project Management") == ["business_management"]
    assert tags_for("Компьютерные игры") == ["graphics_games"]
    assert tags_for("Компьютерная графика") == ["graphics_games"]
    assert tags_for("Linux Administration") == [] and tags_for("UX Design") == ["design_hci"]
    assert tags_for("Android Development") == ["mobile"] and tags_for("Radios") == []


def test_op_names_and_reasons_are_closed_sets():
    with pytest.raises(ValidationError):
        OpResult(op="teleport", ref="x", status="applied")
    with pytest.raises(ValidationError):
        OpResult(op="add", ref="x", status="rejected", reason="because")
    result = run(fresh_state(), context(), AddOp(code="INF451")).results[0]
    assert (result.op, result.reason) == ("add", "not_eligible") and result.params == {"missing": "INF351"}


def test_set_registered_is_the_students_correction_and_checks_the_sections():
    rows = as_ip(sem5_rows(), "INF351")
    ctx = context(rows=rows)
    state = fresh_state()
    assert run(state, ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-01N"]), actor="assistant").results[0].reason == "student_only"
    assert run(state, ctx, SetRegisteredOp(code="MAT351", section_ids=["MAT351-01N"])).results[0].reason == "not_registered"
    assert run(state, ctx, SetRegisteredOp(code="INF351", section_ids=["NOPE-01N"])).results[0].reason == "unknown_section"
    assert run(state, ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-01N", "INF351-03P"])).results[0].reason == "not_a_bundle"
    ok = run(state, ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-02N", "INF351-03P"]))
    assert ok.results[0].status == "applied" and ok.plan_changed
    assert run(ok.state, ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-03P", "INF351-02N"])).results[0].status == "unchanged"


def test_registered_courses_are_not_touched_by_seat_issues():
    rows = as_ip(sem5_rows(), "INF351")
    ctx = context(rows=rows)
    state = run(fresh_state(), ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-01N", "INF351-01P"])).state
    full = sem5_courses()
    for s in full["INF351"].sections:
        s.seats_left = 0
    fresh = context(rows=rows, courses=full)
    assert not {"section_full", "pinned_full", "section_gone"} & set(issue_codes(build_view(state, fresh, NOW)))
    assert propose_repair(state.timetable.section_ids, list(full.values()), state.preferences, registered=state.registered) is None
    result = finalize(state, fresh, confirmed=True, now=NOW)[1]
    assert result.status != "repair_needed"


def test_applying_a_proposal_resets_what_was_dismissed():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    practice = next(i for i in state.timetable.section_ids if i.startswith("INF361-") and i.endswith("P"))
    courses = sem5_courses()
    for c in courses.values():
        for s in c.sections:
            if s.id == practice:
                s.seats_left = 0
    fresh = context(courses=courses)
    state, result = finalize(state, fresh, confirmed=True, now=NOW)
    assert result.status == "repair_needed"
    state = apply_repair(state, result.repair.id, fresh, NOW)[0]
    assert state.repair_dismissed == [] and state.repair is None


# ---------- a slot row with a result counts as its course (round 2, item 1) ----------

def _slot_rows(**slot):
    rows = [r for r in graded_history()]
    rows += [row("INF3XX", 5, kind="elective", slot=True, group="Technical elective", selected="INF361", **slot),
             row("INF451", 6, choosable=True), row("INF4XX", 6, kind="elective", slot=True, choosable=True)]
    return rows


def _slot_courses():
    return sem5_courses() | {"INF456": course("INF456", sec("INF456-01N", "lecture", 9, ("sat", "10:30", "11:20")),
                                               requires=["INF361"], title="Advanced ML", kind="elective")}


def _ctx(rows, term):
    from types import SimpleNamespace

    from bytan.plan_service import context_from
    from tests.planner_data import FixtureData
    data = FixtureData(rows=rows, courses=_slot_courses(),
                       elective_options={(6, "INF4XX"): [ElectiveOption(code="INF456", title="Advanced ML", credits=5)]})
    return context_from(data, SimpleNamespace(program="", year=3, credit_limit=21, source="email"), term)


def _six(rows):
    return _ctx(rows, "s6")


def test_a_prerequisite_taken_through_a_slot_counts_conditionally():
    ctx = _six(_slot_rows(ip=True))
    assert "INF361" in ctx.student.in_progress and "INF3XX" not in ctx.student.in_progress
    out = run(fresh_state("s6"), ctx, ChooseElectiveOp(slot="INF4XX", code="INF456"))
    assert out.results[0].status == "applied"
    view = build_view(out.state, ctx, NOW, out.build)
    assert next(c for c in view.courses if c.code == "INF456").status == "provisional"
    assert next(c for c in view.courses if c.code == "INF456").provisional_for[0].code == "INF361"


def test_a_registered_slot_course_is_shown_under_its_own_title():
    ctx = _ctx(_slot_rows(ip=True), "s5")
    ml = next(c for c in build_view(fresh_state("s5"), ctx, NOW).courses if c.code == "INF361")
    assert (ml.title, ml.credits, ml.status) == ("Machine Learning", 5, "registered")
    # Even a context built from raw rows (not through context_from) shows the course, not the slot.
    from dataclasses import replace
    raw = replace(ctx, rows=_slot_rows(ip=True), req=__import__("bytan.domain.term", fromlist=["requirements"]).requirements(_slot_rows(ip=True), 5))
    assert next(c for c in build_view(fresh_state("s5"), raw, NOW).courses if c.code == "INF361").title == "Machine Learning"


def test_a_graded_slot_row_counts_as_a_passed_course():
    ctx = _six(_slot_rows(grade="B"))
    assert "INF361" in ctx.student.passed
    out = run(fresh_state("s6"), ctx, ChooseElectiveOp(slot="INF4XX", code="INF456"))
    assert out.results[0].status == "applied"
    assert next(c for c in build_view(out.state, ctx, NOW, out.build).courses if c.code == "INF456").status == "available"


# ---------- pane contract (round 2, item 3) ----------

def test_is_open_row_is_the_one_open_slot_filter():
    from bytan.domain.term import is_open_row
    assert is_open_row(row("A", 5)) and not is_open_row(row("A", 5, ip=True)) and not is_open_row(row("A", 5, grade="B"))
    assert is_open_row(row("A", 5, grade="ip", passed=False))  # a lowercase 'ip' is no result, as the domain reads it


def test_a_locked_course_names_its_missing_prerequisites_with_titles_and_params_tell_corequisites_apart():
    courses = sem5_courses() | {
        "XXX": course("XXX", sec("XXX-01N", "lecture", 9, ("sat", "08:30", "09:20")), requires=["INF351"], title="Advanced X")}
    courses["XXX"].corequires = ["MAT351"]
    ctx = context(rows=sem5_rows() + [row("XXX", 6, choosable=True)], courses=courses, semester=6)
    view = build_view(fresh_state("s6"), ctx, NOW)
    xxx = next(c for c in view.courses if c.code == "XXX")
    assert [(p.code, p.title) for p in xxx.missing] == [("INF351", "INF351")] and xxx.status == "locked"
    assert xxx.params == {"missing": "INF351", "missing_co": "MAT351"}
    ahead = context(rows=sem5_rows() + [row("XXX", 7, choosable=True)], courses=courses, semester=6)
    out = run(fresh_state("s6"), ahead, AddOp(code="XXX"))
    assert out.results[0].params == {"missing": "INF351", "missing_co": "MAT351"}


def test_course_sections_list_every_bundle_with_what_fits_and_what_is_held():
    from bytan.domain.plan import course_sections
    ctx = context()
    state = run(fresh_state(), ctx, PinOp(section_id="INF351-02P")).state
    result = course_sections(state, ctx, "inf351")
    assert result.code == "INF351" and result.links_known and result.pins == ["INF351-02P"]
    by_ids = {tuple(b.section_ids): b for b in result.bundles}
    assert set(by_ids) == {("INF351-01N", "INF351-01P"), ("INF351-01N", "INF351-02P"), ("INF351-02N", "INF351-03P")}
    assert [b.current for b in by_ids.values()] == [False, True, False] and by_ids[("INF351-01N", "INF351-02P")].pinned
    assert all(b.fits for b in result.bundles) and by_ids[("INF351-02N", "INF351-03P")].seats_left == 10
    outside = course_sections(state, ctx, "INF372")  # a course outside the plan has sections too
    assert outside.code == "INF372" and not outside.registered and not any(b.current for b in outside.bundles)
    assert course_sections(state, ctx, "NOPE") is None


# ---------- round 3 ----------

def test_sync_settles_when_a_registered_section_stays_unknown():
    rows = as_ip(sem5_rows(), "INF351")
    ctx = context(rows=rows)
    state = fresh_state()
    rebuild(state, ctx, NOW)
    assert not any(i.startswith("INF351") for i in state.timetable.section_ids)
    once = sync_registered(state, ctx, NOW)
    assert once is state  # nothing to learn: no new version, nothing to store
    assert sync_registered(once, ctx, NOW) is once
    # A guessed section is dropped once; after that the state is stable.
    guessed = fresh_state().model_copy(update={"timetable": state.timetable.model_copy(update={"section_ids": ["INF351-01N", "MAT351-01N"]})})
    first = sync_registered(guessed, ctx, NOW)
    assert first.version == guessed.version + 1 and "INF351-01N" not in first.timetable.section_ids
    assert sync_registered(first, ctx, NOW) is first


def test_course_facts_carry_the_verdict_with_the_provisional_rule_and_the_sections():
    from bytan.domain.plan import course_facts
    rows = as_ip(sem5_rows(), "INF351")
    ctx = context(rows=rows, semester=6)
    facts = course_facts(fresh_state("s6"), ctx, "inf451")
    assert (facts.eligible, facts.reason_code, [p.code for p in facts.provisional_for]) == (True, "provisional", ["INF351"])
    assert [p.code for p in facts.requires] == ["INF351"] and facts.in_plan and facts.source == "mandatory"
    assert facts.sections.bundles
    ml = course_facts(fresh_state("s6"), ctx, "INF361")
    assert (ml.in_plan, ml.source, ml.title) == (False, None, "Machine Learning") and ml.unlocks == []
    assert course_facts(fresh_state("s6"), ctx, "NOPE") is None
    assert [p.code for p in course_facts(fresh_state("s6"), ctx, "INF351").unlocks] == ["INF451", "INF452"]


# ---------- planner core follow-ups ----------

def _options_with_unavailable_inf372():
    return {(5, "INF3XX"): [
        ElectiveOption(code="INF361", title="Machine Learning", credits=5),
        ElectiveOption(code="INF372", title="Web Development", credits=5, available=False),
    ]}


def test_plan_context_carries_the_date_it_is_given():
    from tests.planner_data import AUGUST
    assert context().today == AUGUST


def test_choosing_an_option_the_portal_does_not_offer_is_rejected_as_unavailable():
    ctx = context(options=_options_with_unavailable_inf372())
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF372"))
    assert [(r.status, r.reason) for r in out.results] == [("rejected", "option_unavailable")]
    assert out.state.slot_choices == {}
    ok = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    assert [(r.status, r.reason) for r in ok.results] == [("applied", None)]


def test_facts_of_an_option_offered_in_no_slot_say_option_unavailable():
    from bytan.domain.plan import course_facts
    ctx = context(options=_options_with_unavailable_inf372())
    facts = course_facts(fresh_state(), ctx, "INF372")
    assert (facts.eligible, facts.reason_code) == (False, "option_unavailable")
    assert course_facts(fresh_state(), ctx, "INF361").eligible is not False


def test_an_option_unavailable_in_one_slot_but_offered_in_another_is_not_unavailable():
    from bytan.domain.plan import course_facts
    options = _options_with_unavailable_inf372() | {(5, "HUM3XX"): [ElectiveOption(code="INF372", title="Web Development", credits=5)]}
    facts = course_facts(fresh_state(), context(options=options), "INF372")
    assert facts.reason_code != "option_unavailable" and facts.eligible is not False


def test_an_add_that_counts_only_if_a_prerequisite_in_progress_is_passed_is_applied_provisionally():
    courses = sem5_courses() | {"XXX": course("XXX", sec("XXX-01N", "lecture", 9, ("sat", "08:30", "09:20")), requires=["INF351"])}
    ctx = context(rows=as_ip(sem5_rows(), "INF351") + [row("XXX", 7, choosable=True)], courses=courses, semester=6)
    out = run(fresh_state("s6"), ctx, AddOp(code="XXX"))
    (result,) = out.results
    assert (result.status, result.reason, result.params) == ("applied", "provisional", {"prerequisites": "INF351"})
    assert [e.code for e in out.state.added] == ["XXX"]


def test_a_plain_add_stays_applied_without_a_reason():
    out = run(fresh_state(), context(), AddOp(code="INF271"))
    assert [(r.status, r.reason, r.params) for r in out.results] == [("applied", None, {})]


def test_a_provisional_choose_elective_lists_every_prerequisite_in_progress_sorted():
    rows = _slot_rows(ip=True) + [row("INF201B", 5, ip=True)]
    courses = _slot_courses()
    courses["INF456"].requires = ["INF361", "INF201B"]
    from types import SimpleNamespace

    from bytan.plan_service import context_from
    from tests.planner_data import FixtureData
    data = FixtureData(rows=rows, courses=courses,
                       elective_options={(6, "INF4XX"): [ElectiveOption(code="INF456", title="Advanced ML", credits=5)]})
    ctx = context_from(data, SimpleNamespace(program="", year=3, credit_limit=21, source="email"), "s6")
    out = run(fresh_state("s6"), ctx, ChooseElectiveOp(slot="INF4XX", code="INF456"))
    (result,) = out.results
    assert (result.status, result.reason, result.params) == ("applied", "provisional", {"prerequisites": "INF201B,INF361"})


def test_facts_of_a_curriculum_row_without_a_course_come_from_the_row():
    from bytan.domain.plan import course_facts
    rows = sem5_rows() + [row("NOC1", 5, choosable=True, title="No data")]
    ctx = context(rows=rows)
    planned = course_facts(fresh_state(), ctx, "NOC1")
    assert (planned.eligible, planned.reason_code, planned.row_status, planned.sections) == (None, "no_course_data", "planned", None)
    assert (planned.title, planned.semester, planned.prerequisites_known, planned.in_plan) == ("No data", 5, False, True)
    passed = course_facts(fresh_state(), ctx, "MAT101")
    assert (passed.eligible, passed.reason_code, passed.row_status, passed.sections) == (False, "already_passed", "passed", None)
    taking = course_facts(fresh_state(), context(rows=as_ip(rows, "NOC1")), "noc1")
    assert (taking.eligible, taking.reason_code, taking.row_status) == (False, "in_progress", "in_progress")
    failed = course_facts(fresh_state(), context(rows=sem5_rows() + [row("NOC2", 5, grade="F", choosable=True)]), "NOC2")
    assert (failed.row_status, failed.reason_code) == ("failed", "no_course_data")
    assert course_facts(fresh_state(), ctx, "ZZZ999") is None
