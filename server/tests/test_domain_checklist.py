from bytan.domain.checklist import finalize, set_done
from bytan.domain.plan import apply_ops, apply_repair, build_view, rebuild
from bytan.schemas import AddOp, ChooseElectiveOp, SkipSlotOp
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


def planned(ctx, *ops):
    return apply_ops(fresh_state(), list(ops), ctx, "student", NOW).state


def test_blocking_issue_refuses_with_the_list():
    courses = sem5_courses()
    courses["MAT351"] = courses["MAT351"].model_copy(update={"requires": ["MAT999"]})
    ctx = context(courses=courses)
    state = planned(ctx, SkipSlotOp(slot="INF3XX"))
    new, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "blocked" and [i.code for i in result.issues] == ["not_eligible"]
    assert new is state


def test_warnings_do_not_block_but_need_confirmation():
    ctx = context()
    state = planned(ctx, AddOp(code="INF271"))  # slot left unchosen
    _, asked = finalize(state, ctx, confirmed=False, now=NOW)
    assert asked.status == "needs_confirmation"
    assert "slot_unchosen" in [i.code for i in asked.issues]
    new, done = finalize(state, ctx, confirmed=True, now=NOW)
    assert done.status == "done" and new.final is not None and new.version == state.version + 1


def test_over_credit_limit_never_blocks():
    ctx = context(credit_limit=5)
    state = planned(ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    _, asked = finalize(state, ctx, confirmed=False, now=NOW)
    assert asked.status == "needs_confirmation" and [i.code for i in asked.issues] == ["over_credit_limit"]
    _, done = finalize(state, ctx, confirmed=True, now=NOW)
    assert done.status == "done"


def test_full_section_stops_with_a_proposal_and_leaves_the_timetable_alone():
    ctx = context()
    state = planned(ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    courses = sem5_courses()
    victim = next(i for i in state.timetable.section_ids if i.startswith("INF351-") and i.endswith("P"))
    next(x for x in courses["INF351"].sections if x.id == victim).seats_left = 0
    new, result = finalize(state, context(courses=courses), confirmed=True, now=NOW)
    assert result.status == "repair_needed" and result.repair.reasons == {victim: "full"}
    assert new.timetable == state.timetable and new.repair == result.repair and new.final is None


def test_checklist_is_ordered_by_risk_with_backups_and_keeps_registered_rows_last():
    rows = graded_history() + [row("INF271", 5, ip=True), row("INF351", 5, choosable=True),
                               row("MAT351", 5, choosable=True),
                               row("INF3XX", 5, kind="elective", slot=True, choosable=True)]
    ctx = context(rows=rows)
    state = fresh_state()
    # Registered section is full in SDU: that must not stop 'done' or earn a replacement.
    state.registered = {"INF271": [sec("INF271-01N", "lecture", 0, ("thu", "08:30", "10:20"))]}
    state = apply_ops(state, [ChooseElectiveOp(slot="INF3XX", code="INF361")], ctx, "student", NOW).state
    new, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "done"
    final = result.final
    seats = [r.seats_left for r in final.rows if not r.registered]
    assert seats == sorted(seats)
    assert final.rows[-1].registered and final.rows[-1].section_id == "INF271-01N" and final.rows[-1].backups == []
    inf351_p = next(r for r in final.rows if r.course_code == "INF351" and r.kind == "practice")
    assert inf351_p.backups  # another practice of the same lecture
    assert final.seats_at == NOW
    view = build_view(new, ctx, NOW)
    assert view.stage == "final" and "refresh_seats" in view.next_actions


def test_ticks_survive_a_redone_checklist_for_rows_that_remain():
    ctx = context()
    state = planned(ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    state, _ = finalize(state, ctx, confirmed=True, now=NOW)
    state = set_done(state, ["MAT351-01N", "NOT-A-ROW"])
    assert state.final.done == ["MAT351-01N"]
    again, _ = finalize(state, ctx, confirmed=True, now=NOW)
    assert again.final.done == ["MAT351-01N"]


def test_empty_plan_finalizes_to_an_empty_checklist():
    rows = graded_history() + [row("INF3XX", 5, kind="elective", slot=True, choosable=True)]
    ctx = context(rows=rows, courses={"X": course("X")})
    state = planned(ctx, SkipSlotOp(slot="INF3XX"))
    _, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "done" and result.final.rows == []


def test_set_done_without_a_checklist_is_a_no_op():
    state = fresh_state()
    assert set_done(state, ["A"]) is state


def test_sem5_rows_fixture_is_live():
    assert context(rows=sem5_rows()).live


def test_course_with_every_bundle_full_asks_for_confirmation_instead_of_looping_on_repairs():
    from bytan.domain.timetable import propose_repair
    ctx = context()
    state = planned(ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    courses = sem5_courses()
    for s in courses["INF351"].sections:
        s.seats_left = 0
    full = context(courses=courses)
    plan = [courses[c] for c in ("INF351", "MAT351", "INF361")]
    assert propose_repair(state.timetable.section_ids, plan, state.preferences) is None
    _, asked = finalize(state, full, confirmed=False, now=NOW)
    assert asked.status == "needs_confirmation" and "section_full" in [i.code for i in asked.issues]
    _, done = finalize(state, full, confirmed=True, now=NOW)
    assert done.status == "done"


def test_vanished_section_without_a_replacement_does_not_drop_the_course():
    from bytan.domain.timetable import propose_repair
    ctx = context()
    state = planned(ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    courses = sem5_courses()
    mat = courses["MAT351"]
    mat.sections = [s for s in mat.sections if s.kind == "lecture"]
    mat.sections[0].children = []
    plan = [courses[c] for c in ("INF351", "MAT351", "INF361")]
    assert propose_repair(state.timetable.section_ids, plan, state.preferences) is None
    _, asked = finalize(state, context(courses=courses), confirmed=False, now=NOW)
    assert asked.status == "needs_confirmation" and "section_gone" in [i.code for i in asked.issues]


def test_first_done_with_a_vanished_practice_proposes_the_open_one_without_previous_rows():
    ctx = context()
    state = planned(ctx, ChooseElectiveOp(slot="INF3XX", code="INF361"))
    assert {"INF351-01N", "INF351-02P"} <= set(state.timetable.section_ids) and state.final is None
    courses = sem5_courses()
    inf = courses["INF351"]
    inf.sections = [s for s in inf.sections if s.id != "INF351-02P"]
    inf.sections[0].children = ["INF351-01P"]
    _, result = finalize(state, context(courses=courses), confirmed=True, now=NOW)
    assert result.status == "repair_needed"
    assert result.repair.reasons == {"INF351-02P": "gone"}
    assert result.repair.replaced == {"INF351-02P": ["INF351-01P"]}


def test_held_course_keeps_its_vanished_section_and_done_asks_about_it():
    rows = graded_history() + [row("AAA", 5, choosable=True), row("BBB", 5, choosable=True)]
    courses = {
        "AAA": course("AAA", sec("AAA-01N", "lecture", 5, ("mon", "10:30", "11:20")),
                      sec("AAA-02N", "lecture", 5, ("tue", "10:30", "11:20")), links=False),
        "BBB": course("BBB", sec("BBB-01N", "lecture", 5, ("wed", "10:30", "11:20"), children=["BBB-01P"]),
                      sec("BBB-01P", "practice", 5, ("thu", "10:30", "11:20"))),
    }
    ctx = context(rows=rows, courses=courses, options={})
    state = fresh_state()
    rebuild(state, ctx, NOW)
    state, done = finalize(state, ctx, confirmed=True, now=NOW)
    assert done.status == "done" and "BBB-01P" in state.timetable.section_ids
    changed = {k: v.model_copy(deep=True) for k, v in courses.items()}
    changed["AAA"].sections[0].seats_left = 0  # AAA-01N fills; AAA-02N is open
    changed["BBB"].sections = changed["BBB"].sections[:1]
    changed["BBB"].sections[0].children = []
    fresh = context(rows=rows, courses=changed, options={})
    state, asked = finalize(state, fresh, confirmed=True, now=NOW)
    assert asked.status == "repair_needed"
    assert "BBB-01P" in asked.repair.section_ids and asked.repair.unresolved == ["BBB"]
    state, _ = apply_repair(state, asked.repair.id, fresh, NOW)
    assert "BBB-01P" in state.timetable.section_ids
    _, again = finalize(state, fresh, confirmed=False, now=NOW)
    assert again.status == "needs_confirmation" and "section_gone" in [i.code for i in again.issues]
