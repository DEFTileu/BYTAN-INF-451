import pytest

from bytan.domain.checklist import finalize, set_done
from bytan.domain.conflicts import find_conflicts
from bytan.domain.plan import (
    apply_ops,
    apply_repair,
    build_view,
    from_v1,
    make_alternatives,
    normalize_time,
    rebuild,
    record,
    select_alternative,
    sync_registered,
    undo,
)
from bytan.domain.timetable import propose_repair
from bytan.schemas import (
    AddOp,
    ChooseElectiveOp,
    ClearElectiveOp,
    FreeDayPref,
    PinOp,
    Preferences,
    RemoveOp,
    RestoreOp,
    SetPreferencesOp,
    SetRegisteredOp,
    SkipSlotOp,
    TimeInput,
)
from tests.planner_data import (
    NOW,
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


def codes(view):
    return [c.code for c in view.courses]


def issue_codes(view):
    return [i.code for i in view.issues]


# ---------- the default plan ----------

def test_default_plan_has_the_mandatory_courses_an_empty_slot_and_suggests_the_retake():
    ctx = context()
    view = build_view(fresh_state(), ctx, NOW)
    assert codes(view) == ["INF351", "MAT351"]
    assert view.credits == 10 and view.stage == "courses"
    assert "slot_unchosen" in issue_codes(view)
    assert [c.code for c in view.candidates if c.kind == "retake"] == ["INF271"]
    assert view.next_actions[:2] == ["choose_elective:INF3XX", "decide_retake:INF271"]


def test_slot_filled_in_the_portal_cart_counts_as_chosen():
    ctx = context(rows=sem5_rows(selected="INF372"))
    view = build_view(fresh_state(), ctx, NOW)
    assert codes(view) == ["INF351", "MAT351", "INF372"]
    assert view.slots[0].choice == "INF372" and view.slots[0].choice_from == "portal"
    assert "slot_unchosen" not in issue_codes(view)
    assert view.stage == "timetable"


def test_preview_term_has_no_timetable_and_no_seat_issues():
    ctx = context(semester=6)
    view = build_view(fresh_state("s6"), ctx, NOW)
    assert view.term.mode == "preview" and view.timetable is None
    assert codes(view) == ["INF451", "INF452"]
    assert not {"seats_unverified", "no_sections", "unplaced"} & set(issue_codes(view))
    # INF451 needs INF351, which is not passed yet.
    assert "not_eligible" in issue_codes(view)


def test_a_plan_cannot_be_read_or_changed_against_another_term():
    seven = context(rows=sem5_rows() + [row("INF471", 7, choosable=True)], semester=7)
    s5 = run(fresh_state("s5"), context(), AddOp(code="INF271")).state
    for call in (lambda: build_view(s5, seven, NOW), lambda: run(s5, seven, AddOp(code="INF271")),
                 lambda: finalize(s5, seven, True, NOW), lambda: sync_registered(s5, seven, NOW)):
        with pytest.raises(ValueError, match="s5 read against s7"):
            call()
    own = build_view(fresh_state("s7"), seven, NOW)
    assert own.term.term_id == "s7" and "INF271" not in codes(own)


# ---------- operations ----------

def test_add_sets_the_source_from_the_candidate_kind():
    out = run(fresh_state(), context(), AddOp(code="INF271"))
    assert out.results[0].status == "applied"
    assert [(a.code, a.source) for a in out.state.added] == [("INF271", "retake")]


def test_add_rejects_with_the_rule_reason():
    ctx = context()
    out = run(fresh_state(), ctx, AddOp(code="INF451"), AddOp(code="MAT101"), AddOp(code="XYZ999"),
              AddOp(code="INF351"))
    assert [(r.status, r.reason) for r in out.results] == [
        ("rejected", "not_eligible"), ("rejected", "already_passed"), ("rejected", "not_in_curriculum"),
        ("rejected", "already_in_plan"),
    ]
    assert "INF351" in out.results[0].message
    assert out.changed is False and out.state.version == 0


def test_prerequisite_cycle_is_rejected_without_looping():
    courses = sem5_courses() | {
        "CYA": course("CYA", sec("CYA-01N", "lecture", 9, ("sat", "08:30", "09:20")), requires=["CYB"]),
        "CYB": course("CYB", sec("CYB-01N", "lecture", 9, ("sat", "10:30", "11:20")), requires=["CYA"]),
    }
    ctx = context(rows=sem5_rows() + [row("CYA", 7, choosable=True), row("CYB", 7, choosable=True)], courses=courses)
    out = run(fresh_state(), ctx, AddOp(code="CYA"), AddOp(code="CYB"))
    assert [r.reason for r in out.results] == ["not_eligible", "not_eligible"]


def test_batch_applies_what_passes_and_bumps_the_version_once():
    out = run(fresh_state(), context(), AddOp(code="INF271"), AddOp(code="INF451"),
              ChooseElectiveOp(slot="INF3XX", code="INF361"))
    assert [r.status for r in out.results] == ["applied", "rejected", "applied"]
    assert out.state.version == 1
    assert out.state.slot_choices == {"INF3XX": "INF361"}
    assert out.state.timetable.section_ids  # rebuilt automatically


def test_choose_elective_checks_the_option_list_and_eligibility():
    ctx = context()
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF380"),
              ChooseElectiveOp(slot="INF3XX", code="INF999"), ChooseElectiveOp(slot="NOPE", code="INF361"))
    assert [r.reason for r in out.results] == ["not_eligible", "not_an_option", "unknown_slot"]


def test_unreadable_prerequisites_are_added_with_a_prereq_unknown_issue():
    ctx = context()
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF390"))
    assert out.results[0].status == "applied"
    view = build_view(out.state, ctx, NOW, out.build)
    assert next(c for c in view.courses if c.code == "INF390").status == "prereq_unknown"
    assert "prereq_unknown" in issue_codes(view)


def test_choosing_an_elective_unskips_the_slot_and_clearing_empties_it():
    ctx = context()
    state = run(fresh_state(), ctx, SkipSlotOp(slot="INF3XX")).state
    assert build_view(state, ctx, NOW).stage == "timetable"
    state = run(state, ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    assert state.skipped_slots == []
    state = run(state, ctx, ClearElectiveOp(slot="INF3XX")).state
    assert state.slot_choices == {"INF3XX": None}


def test_clearing_overrides_the_portal_cart_pick():
    ctx = context(rows=sem5_rows(selected="INF372"))
    state = run(fresh_state(), ctx, ClearElectiveOp(slot="INF3XX")).state
    assert "INF372" not in codes(build_view(state, ctx, NOW))


def test_assistant_removing_a_mandatory_course_needs_confirmation_and_a_click_does_not():
    ctx = context()
    asked = run(fresh_state(), ctx, RemoveOp(code="INF351"), actor="assistant")
    assert asked.results[0].status == "needs_confirmation" and asked.results[0].confirm_id == "remove:INF351"
    assert asked.state.excluded == [] and asked.changed is False
    # The confirm card is the student's own click: the same remove, sent as the student, applies at once.
    clicked = run(fresh_state(), ctx, RemoveOp(code="INF351"))
    assert clicked.state.excluded == ["INF351"]
    view = build_view(clicked.state, ctx, NOW)
    assert "mandatory_excluded" in issue_codes(view)
    restored = run(clicked.state, ctx, RestoreOp(code="INF351")).state
    assert restored.excluded == []


def test_pin_replaces_a_pin_of_the_same_kind_and_a_lecture_pin_drops_unlinked_practices():
    ctx = context()
    state = run(fresh_state(), ctx, PinOp(section_id="INF351-01P")).state
    state = run(state, ctx, PinOp(section_id="INF351-02P")).state
    assert state.pins == ["INF351-02P"]
    state = run(state, ctx, PinOp(section_id="INF351-02N")).state
    assert state.pins == ["INF351-02N"]  # 02P is not a child of 02N
    assert set(state.timetable.section_ids) >= {"INF351-02N", "INF351-03P"}


def test_pin_rejects_a_section_of_a_course_not_in_the_plan():
    out = run(fresh_state(), context(), PinOp(section_id="INF372-01N"), PinOp(section_id="ZZZ-01N"))
    assert [r.reason for r in out.results] == ["not_in_plan", "unknown_section"]


def test_preferences_normalize_times_and_reject_nonsense():
    ctx = context()
    out = run(fresh_state(), ctx, SetPreferencesOp(earliest_start=TimeInput(time="10", hard=True),
                                                  free_days=[FreeDayPref(day="fri", hard=True)],
                                                  interests=["ai_ml"]))
    prefs = out.state.preferences
    assert (prefs.earliest_start.time, prefs.earliest_start.hard) == ("10:00", True)
    assert out.state.interests == ["ai_ml"]
    bad = run(out.state, ctx, SetPreferencesOp(latest_end=TimeInput(time="25:99")))
    assert bad.results[0].reason == "invalid_time"
    assert [normalize_time(t) for t in ("9.30", "10:30", " 8 ", "x")] == ["09:30", "10:30", "08:00", None]


def test_hard_friday_is_respected_after_a_rebuild():
    ctx = context()
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF372"),
              SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)]))
    view = build_view(out.state, ctx, NOW, out.build)
    assert "fri" not in view.timetable.metrics.days
    assert [u.code for u in view.unplaced] == ["INF372"]  # its only practice is on Friday
    assert "unplaced" in issue_codes(view)
    assert out.build.diagnostics.relaxations[0].kind == "free_day"


def test_v1_preferences_become_soft():
    v2 = from_v1(Preferences(earliest_start="10:30", free_days=["fri"]))
    assert v2.earliest_start.hard is False and v2.free_days[0].hard is False


def test_plan_change_resets_alternatives_and_outdates_the_checklist():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state, _ = make_alternatives(state, ctx)
    assert state.alternatives
    state, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "done"
    after = run(state, ctx, AddOp(code="INF271")).state
    assert after.alternatives == [] and after.final.outdated
    assert "final_outdated" in issue_codes(build_view(after, ctx, NOW))


def test_registered_with_a_known_section_blocks_its_time_and_without_one_is_flagged():
    rows = graded_history() + [row("INF271", 5, ip=True), row("INF351", 5, choosable=True), row("MAT351", 5, choosable=True)]
    ctx = context(rows=rows, options={})
    view = build_view(fresh_state(), ctx, NOW)
    assert "registered_section_unknown" in issue_codes(view)
    state = fresh_state()
    state.registered = {"INF271": [sec("INF271-09N", "lecture", 0, ("mon", "10:30", "12:20"))]}
    rebuild(state, ctx, NOW)
    assert "INF351-01N" not in state.timetable.section_ids
    view = build_view(state, ctx, NOW)
    assert "registered_section_unknown" not in issue_codes(view)
    assert not {"section_full", "pinned_full", "section_gone"} & set(issue_codes(view))


def test_sync_moves_an_ip_course_s_sections_from_the_checklist_into_registered():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    later = context(rows=rows)
    synced = sync_registered(state, later, NOW)
    assert {s.id for s in synced.registered["INF351"]} == {i for i in state.timetable.section_ids if i.startswith("INF351")}
    assert synced.version == state.version + 1  # a portal fact: no history step, but readers must see the change
    assert not any(i.startswith("INF351") for i in synced.timetable.section_ids)


def test_over_credit_limit_is_a_warning_never_a_block():
    ctx = context(credit_limit=10)
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    view = build_view(state, ctx, NOW)
    issue = next(i for i in view.issues if i.code == "over_credit_limit")
    assert issue.severity == "warning"
    assert run(state, ctx, AddOp(code="INF271")).results[0].status == "applied"


# ---------- history ----------

def test_one_history_step_per_turn_and_undo_rolls_back_the_whole_turn():
    ctx = context()
    s0 = fresh_state()
    history = []
    first = run(s0, ctx, AddOp(code="INF271"), actor="assistant")
    history = record(history, s0, "turn-1", "assistant", "+INF271")
    second = run(first.state, ctx, SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)]), actor="assistant")
    history = record(history, first.state, "turn-1", "assistant", "fri free")
    assert len(history) == 1 and [i.params["text"] for i in history[0].summary] == ["+INF271", "fri free"]
    restored, history = undo(second.state, history)
    assert restored.added == [] and restored.preferences.free_days == []
    assert restored.version == second.state.version + 1 and history == []


def test_stop_mid_turn_undo_rolls_back_exactly_what_was_applied():
    ctx = context()
    s0 = fresh_state()
    applied = run(s0, ctx, AddOp(code="INF271"), actor="assistant")
    history = record([], s0, "turn-9", "assistant", "+INF271")
    # The turn was stopped here; the next tool call never ran.
    restored, _ = undo(applied.state, history)
    assert restored.added == []


def test_a_click_during_a_turn_is_its_own_step_and_history_keeps_20():
    s = fresh_state()
    history = record([], s, "turn-1", "assistant", "a")
    history = record(history, s, "click-1", "student", "b")
    assert [h.turn_id for h in history] == ["turn-1", "click-1"]
    for i in range(30):
        history = record(history, s, f"click-{i + 2}", "student", "x")
    assert len(history) == 20


def test_undo_with_empty_history_is_none():
    assert undo(fresh_state(), []) is None


# ---------- alternatives, replacements, ticks ----------

def _finalized(ctx, *ops):
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"), *ops).state
    state, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "done"
    return state


def _fill(section_id):
    courses = sem5_courses()
    for c in courses.values():
        for s in c.sections:
            if s.id == section_id:
                s.seats_left = 0
    return courses


def _propose(state, courses):
    plan = [courses[c] for c in ("INF351", "MAT351", "INF361")]
    return propose_repair(state.timetable.section_ids, plan, state.preferences, pins=set(state.pins))


def test_selecting_an_alternative_after_done_outdates_the_checklist():
    ctx = context()
    state = _finalized(ctx)
    state, _ = make_alternatives(state, ctx)
    other = next(a for a in state.alternatives if sorted(a.section_ids) != sorted(state.timetable.section_ids))
    new, result = select_alternative(state, other.id, ctx, NOW)
    assert result.status == "applied" and new.final.outdated
    assert new.timetable.section_ids == other.section_ids
    assert select_alternative(state, "Z", ctx, NOW)[1].reason == "unknown_alternative"


def test_accepted_replacement_updates_the_snapshot_keeps_other_ticks_and_moves_the_pin():
    ctx = context()
    state = _finalized(ctx, PinOp(section_id="INF361-01P"))
    version = state.version
    state = set_done(state, ["MAT351-01N", "INF361-01P"])
    assert state.version == version  # ticks are a view change
    courses = _fill("INF361-01P")
    fresh = context(courses=courses)
    assert "pinned_full" in issue_codes(build_view(state, fresh, NOW))
    proposal = _propose(state, courses)
    state = state.model_copy(update={"repair": proposal})
    assert state.timetable.section_ids == proposal.base_section_ids  # proposing changed nothing
    new, result = apply_repair(state, proposal.id, fresh, NOW)
    assert result.status == "applied"
    assert "INF361-02P" in new.timetable.section_ids and "INF361-01P" not in new.timetable.section_ids
    assert new.pins == ["INF361-02P"]
    assert not new.final.outdated
    rows = {r.section_id for r in new.final.rows}
    assert "INF361-02P" in rows and "INF361-01P" not in rows and "MAT351-01N" in rows
    assert new.final.done == ["MAT351-01N"]
    assert apply_repair(new, proposal.id, fresh, NOW)[1].reason == "stale_proposal"


def test_undo_after_a_replacement_keeps_the_current_ticks():
    ctx = context()
    state = _finalized(ctx)
    practice = next(i for i in state.timetable.section_ids if i.startswith("INF361-") and i.endswith("P"))
    courses = _fill(practice)
    fresh = context(courses=courses)
    before = set_done(state, ["MAT351-01N"]).model_copy(update={"repair": _propose(state, courses)})
    after, result = apply_repair(before, before.repair.id, fresh, NOW)
    assert result.status == "applied"
    history = record([], before, "click-1", "student", f"replace {practice}")
    after = set_done(after, ["MAT351-01N", "INF351-01N"])
    restored, _ = undo(after, history)
    assert practice in restored.timetable.section_ids
    assert restored.final.done == ["MAT351-01N", "INF351-01N"]


def test_rebuilt_timetable_never_has_a_clash():
    ctx = context()
    out = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"), AddOp(code="INF271"))
    index = {s.id: s for c in ctx.courses.values() for s in c.sections}
    assert find_conflicts([index[i] for i in out.state.timetable.section_ids]) == []
    assert "timetable_conflict" not in issue_codes(build_view(out.state, ctx, NOW, out.build))


# ---------- review fixes ----------

def test_replacing_a_lecture_rewrites_every_checklist_row_of_the_bundle_and_moves_the_pin_to_the_lecture_only():
    ctx = context()
    state = _finalized(ctx, PinOp(section_id="INF351-01N"))
    assert {"INF351-01N", "INF351-02P"} <= set(state.timetable.section_ids)
    courses = _fill("INF351-01N")
    fresh = context(courses=courses)
    state = state.model_copy(update={"repair": _propose(state, courses)})
    new, result = apply_repair(state, state.repair.id, fresh, NOW)
    assert result.status == "applied"
    assert {r.section_id for r in new.final.rows} == set(new.timetable.section_ids)
    assert new.pins == ["INF351-02N"]


def test_repair_that_moves_another_course_rewrites_its_checklist_rows_too():
    rows = graded_history() + [row("AAA", 5, choosable=True), row("BBB", 5, choosable=True)]
    courses = {
        "AAA": course("AAA", sec("AAA-01N", "lecture", 5, ("mon", "10:30", "11:20")),
                      sec("AAA-02N", "lecture", 5, ("tue", "10:30", "11:20")), links=False),
        "BBB": course("BBB", sec("BBB-01N", "lecture", 5, ("tue", "10:30", "11:20")),
                      sec("BBB-02N", "lecture", 1, ("wed", "10:30", "11:20")), links=False),
    }
    ctx = context(rows=rows, courses=courses, options={})
    state = run(fresh_state(), ctx, PinOp(section_id="AAA-01N")).state
    state, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "done" and state.timetable.section_ids == ["AAA-01N", "BBB-01N"]
    filled = {k: v.model_copy(deep=True) for k, v in courses.items()}
    filled["AAA"].sections[0].seats_left = 0
    fresh = context(rows=rows, courses=filled, options={})
    proposal = propose_repair(state.timetable.section_ids, list(filled.values()), state.preferences)
    assert proposal.section_ids == ["AAA-02N", "BBB-02N"]  # BBB had to move out of AAA's way
    new, _ = apply_repair(state.model_copy(update={"repair": proposal}), proposal.id, fresh, NOW)
    assert {r.section_id for r in new.final.rows} == {"AAA-02N", "BBB-02N"}


def test_rejected_preferences_op_leaves_no_trace():
    ctx = context()
    state = fresh_state().model_copy(update={"interests": ["ai_ml"]})
    out = run(state, ctx, AddOp(code="INF271"),
              SetPreferencesOp(clear=["interests", "free_days"], free_days=[FreeDayPref(day="fri", hard=True)],
                               latest_end=TimeInput(time="99")))
    assert [r.status for r in out.results] == ["applied", "rejected"]
    assert out.state.interests == ["ai_ml"] and out.state.preferences.free_days == []


def test_undo_strips_sections_of_courses_registered_since_from_the_timetable():
    ctx = context()
    before = _finalized(ctx)
    after = run(before, ctx, AddOp(code="INF271")).state
    history = record([], before, "click-1", "student", "+INF271")
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    after = sync_registered(after, context(rows=rows), NOW)
    assert "INF351" in after.registered
    restored, _ = undo(after, history)
    assert not any(i.startswith("INF351") for i in restored.timetable.section_ids)
    assert "INF351" in restored.registered
    inf351 = [r for r in restored.final.rows if r.course_code == "INF351"]
    assert inf351 and all(r.registered and r.backups == [] and r.seats_left is None for r in inf351)


def test_assistant_cannot_confirm_its_own_removal_of_a_mandatory_course():
    assert "confirmed" not in RemoveOp.model_fields  # nothing in the op can approve it
    first = run(fresh_state(), context(), RemoveOp(code="INF351"), actor="assistant")
    again = run(first.state, context(), RemoveOp(code="INF351"), actor="assistant")  # following confirm_id
    assert again.results[0].status == "needs_confirmation" and again.state.excluded == []


def test_in_progress_prerequisite_counts_provisionally_and_blocks_nothing():
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    ctx = context(rows=rows, semester=6)
    view = build_view(fresh_state("s6"), ctx, NOW)
    inf451 = next(c for c in view.courses if c.code == "INF451")
    assert (inf451.status, [p.code for p in inf451.provisional_for], inf451.missing) == ("provisional", ["INF351"], [])
    assert inf451.provisional_for[0].title == "INF351"
    assert (inf451.reason_code, inf451.params) == ("provisional", {"codes": "INF351"})
    assert "INF351" in inf451.reason
    assert "not_eligible" not in issue_codes(view)
    assert run(fresh_state("s6"), ctx, AddOp(code="INF452")).results[0].status == "rejected"  # already in the plan
    # A prerequisite in progress in the same semester does not count: it has no result by the time it starts.
    same = context(rows=[r.model_copy(update={"semester": 6}) if r.code == "INF351" else r for r in rows], semester=6)
    assert next(c for c in build_view(fresh_state("s6"), same, NOW).courses if c.code == "INF451").status == "locked"


def test_sync_marks_matching_checklist_rows_registered_without_outdating_it():
    ctx = context()
    state = _finalized(ctx)
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    synced = sync_registered(state, context(rows=rows), NOW)
    flipped = [r for r in synced.final.rows if r.course_code == "INF351"]
    assert flipped and all(r.registered and r.backups == [] for r in flipped)
    assert not synced.final.outdated
    assert synced.final.rows[-len(flipped):] == flipped  # registered rows go last


def test_empty_preferences_op_is_unchanged():
    out = run(fresh_state(), context(), SetPreferencesOp())
    assert out.results[0].status == "unchanged" and out.changed is False


def test_undo_does_not_share_registered_with_the_current_state():
    ctx = context()
    s0 = fresh_state()
    after = run(s0, ctx, AddOp(code="INF271")).state
    after.registered = {"INF271": [sec("INF271-01N", "lecture", 0, ("thu", "08:30", "10:20"))]}
    restored, _ = undo(after, record([], s0, "c", "student", "x"))
    restored.registered["INF271"].append(sec("INF271-01P", "practice", 0, ("fri", "08:30", "09:20")))
    assert len(after.registered["INF271"]) == 1


def test_backups_of_kept_rows_are_recomputed_after_a_replacement():
    rows = graded_history() + [row("AAA", 5, choosable=True), row("BBB", 5, choosable=True)]
    courses = {
        "AAA": course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20")),
                      sec("AAA-02N", "lecture", 5, ("tue", "10:30", "11:20")), links=False),
        "BBB": course("BBB", sec("BBB-01N", "lecture", 9, ("wed", "10:30", "11:20")),
                      sec("BBB-02N", "lecture", 3, ("tue", "10:30", "11:20")), links=False),
    }
    ctx = context(rows=rows, courses=courses, options={})
    state = fresh_state()
    rebuild(state, ctx, NOW)
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    assert state.timetable.section_ids == ["AAA-01N", "BBB-01N"]
    assert [b.section_ids for b in next(r for r in state.final.rows if r.section_id == "AAA-01N").backups] == [["AAA-02N"]]
    filled = {k: v.model_copy(deep=True) for k, v in courses.items()}
    filled["BBB"].sections[0].seats_left = 0  # BBB moves to Tuesday 10:30, where AAA's backup was
    fresh = context(rows=rows, courses=filled, options={})
    proposal = propose_repair(state.timetable.section_ids, list(filled.values()), state.preferences)
    new, _ = apply_repair(state.model_copy(update={"repair": proposal}), proposal.id, fresh, NOW)
    assert new.timetable.section_ids == ["AAA-01N", "BBB-02N"]
    assert next(r for r in new.final.rows if r.section_id == "AAA-01N").backups == []


def test_sync_with_a_checklist_that_disagrees_leaves_the_section_unknown_and_strips_the_guess():
    ctx = context()
    state = _finalized(ctx)
    assert {"INF351-01N", "INF351-02P"} <= {r.section_id for r in state.final.rows}
    state = run(state, ctx, PinOp(section_id="INF351-02N")).state
    assert {"INF351-02N", "INF351-03P"} <= set(state.timetable.section_ids) and state.final.outdated
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    later = context(rows=rows)
    synced = sync_registered(state, later, NOW)
    # The checklist is outdated and names another bundle than the timetable does: BYTAN cannot tell which one
    # the student is in, so it says so instead of picking (decided 2026-11-15); the student confirms with 'Fix'.
    assert "INF351" not in synced.registered
    assert not any(i.startswith("INF351-") for i in synced.timetable.section_ids)
    view = build_view(synced, later, NOW)
    assert "registered_section_unknown" in issue_codes(view)
    fixed = run(synced, later, SetRegisteredOp(code="INF351", section_ids=["INF351-02N", "INF351-03P"]))
    assert fixed.results[0].status == "applied"
    held = {s.id for s in fixed.state.registered["INF351"]}
    assert held == {"INF351-02N", "INF351-03P"}
    view = build_view(fixed.state, later, NOW, fixed.build)
    assert {m.section_id for m in view.timetable.meetings if m.course_code == "INF351"} == held
    assert "registered_section_unknown" not in issue_codes(view)


def test_pin_on_a_practice_that_vanished_before_the_first_done_moves_to_its_replacement():
    rows = graded_history() + [row("YYY", 5, choosable=True)]
    yyy = course("YYY", sec("YYY-01N", "lecture", 5, ("wed", "08:30", "09:20"), children=["YYY-01P", "YYY-02P"]),
                 sec("YYY-01P", "practice", 5, ("thu", "08:30", "09:20")),
                 sec("YYY-02P", "practice", 5, ("thu", "13:30", "14:20")))
    before = context(rows=rows, courses={"YYY": yyy}, options={})
    state = run(fresh_state(), before, PinOp(section_id="YYY-01P")).state
    assert state.timetable.section_ids == ["YYY-01N", "YYY-01P"]
    gone = yyy.model_copy(deep=True)
    gone.sections = [s for s in gone.sections if s.id != "YYY-01P"]
    gone.sections[0].children = ["YYY-02P"]
    after = context(rows=rows, courses={"YYY": gone}, options={})
    state, result = finalize(state, after, confirmed=True, now=NOW)
    assert result.status == "repair_needed"
    state, applied = apply_repair(state, result.repair.id, after, NOW)
    assert applied.status == "applied" and state.pins == ["YYY-02P"]


def test_alternatives_from_before_a_registration_cannot_bring_its_sections_back():
    ctx = context()
    state = run(fresh_state(), ctx, ChooseElectiveOp(slot="INF3XX", code="INF361")).state
    state, _ = make_alternatives(state, ctx)
    stale = list(state.alternatives)
    assert any(i.startswith("INF351-") for a in stale for i in a.section_ids)
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    synced = sync_registered(state, context(rows=rows), NOW)
    assert synced.alternatives == []
    # Even an alternative that survived elsewhere (e.g. a concurrent client) cannot re-add them.
    chosen, result = select_alternative(synced.model_copy(update={"alternatives": stale}), stale[1].id, ctx, NOW)
    assert result.status == "applied"
    assert not any(i.startswith("INF351-") for i in chosen.timetable.section_ids)


def test_undo_to_a_checklist_with_another_bundle_of_a_registered_course_shows_only_the_held_sections():
    ctx = context()
    s = run(fresh_state(), ctx, SkipSlotOp(slot="INF3XX")).state
    f1, _ = finalize(s, ctx, confirmed=True, now=NOW)
    pinned = run(f1, ctx, PinOp(section_id="INF351-01N")).state
    history = record([], f1, "c1", "student", "pin INF351-01N")
    f2, _ = finalize(pinned, ctx, confirmed=True, now=NOW)
    first = {r.section_id for r in f1.final.rows if r.course_code == "INF351"}
    second = {r.section_id for r in f2.final.rows if r.course_code == "INF351"}
    assert first != second  # the pin changed INF351's bundle between the two checklists
    rows = [r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False}) if r.code == "INF351" else r
            for r in sem5_rows()]
    synced = sync_registered(f2, context(rows=rows), NOW)
    held = {x.id for x in synced.registered["INF351"]}
    assert held == second
    restored, _ = undo(synced, history)
    inf351 = [r for r in restored.final.rows if r.course_code == "INF351"]
    assert {r.section_id for r in inf351} == held
    assert all(r.registered and r.backups == [] and r.seats_left is None for r in inf351)
    assert restored.final.rows[-len(inf351):] == inf351
