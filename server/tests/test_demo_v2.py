"""Demo v2 run through the real domain core: an August registration journey for one student (spec §3, §5.2)."""

import pytest

from bytan.demo_v2 import load_demo
from bytan.domain.checklist import finalize
from bytan.domain.conflicts import find_conflicts
from bytan.domain.electives import option_facts, rank
from bytan.domain.grades import gpa
from bytan.domain.plan import (
    PlanContext,
    apply_ops,
    apply_repair,
    build_view,
    plan_courses,
    rebuild,
    slot_keys,
    sync_registered,
)
from bytan.domain.term import default_semester, failed_codes, list_terms, make_term, requirements
from bytan.schemas import AddOp, ChooseElectiveOp, FreeDayPref, PinOp, SetPreferencesOp
from tests.planner_data import NOW, fresh_state, student_of

TECH, HUM = "INF3XX", "HUM3XX"
OPTIONS = [(TECH, c) for c in ("INF361", "INF372", "INF373", "INF380")] + [(HUM, c) for c in ("HUM351", "HUM352", "HUM353")]
FRIDAY_HARD = SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)])


def context(data, semester=None):
    semester = default_semester(data.rows) if semester is None else semester
    return PlanContext(
        term=make_term(semester, data.rows, data.today, "demo"), req=requirements(data.rows, semester), rows=data.rows,
        courses=data.courses, student=student_of(data.rows, 21), credit_limit=21,
        elective_options=data.elective_options, seats_checked_at=data.seats_checked_at)


def planned(ctx, *ops, state=None):
    return apply_ops(state or fresh_state(), list(ops), ctx, "student", NOW)


def held(state, ctx):
    index = {s.id: s for c in ctx.courses.values() for s in c.sections}
    return [index[i] for i in state.timetable.section_ids] + [s for secs in state.registered.values() for s in secs]


def placed_codes(view):
    return {m.course_code for m in view.timetable.meetings}


@pytest.fixture
def data():
    return load_demo()


@pytest.fixture
def ctx(data):
    return context(data)


# ---------- the data itself ----------

def test_loader_shape(data):
    graded = [r for r in data.rows if r.grade]
    assert data.program == "Information Systems" and str(data.today) == "2027-08-12"
    assert {r.semester for r in data.rows} == set(range(1, 9))
    assert 22 <= len(graded) <= 26 and {r.semester for r in graded} == {1, 2, 3, 4}
    assert 2.8 <= gpa((r.grade, r.credits) for r in graded) <= 3.2
    assert [(r.code, r.grade, r.passed) for r in graded if not r.passed] == [("INF271", "F", False)]
    assert {r.semester for r in data.rows if r.choosable} == {5}
    assert all(r.choosable for r in data.rows if r.semester == 5)
    assert set(data.elective_options) == set(slot_keys([r for r in data.rows if r.is_slot])) == {TECH, HUM, "INF4XX"}
    assert [len(data.elective_options[k]) for k in (TECH, HUM)] == [4, 3]
    assert [o.code for k in (TECH, HUM) for o in data.elective_options[k] if o.language == "English"] == ["INF361"]
    for row in data.rows:
        assert row.is_slot or row.code in data.courses
    assert {o.code for opts in data.elective_options.values() for o in opts} <= set(data.courses)


def test_loader_returns_fresh_objects():
    first = load_demo()
    first.courses["INF351"].sections[0].seats_left = 0
    assert load_demo().courses["INF351"].sections[0].seats_left == 22


def test_sections_use_sdu_periods_and_links():
    sections = [s for c in load_demo().courses.values() for s in c.sections]
    assert sections
    for s in sections:
        assert s.id == f"{s.course_code}-{s.number}{ {'lecture': 'N', 'practice': 'P', 'lab': 'L'}[s.kind] }"
        assert s.seats_left == s.capacity - s.enrolled >= 0
        for sl in s.slots:
            h, m = map(int, sl.start.split(":"))
            end_h, end_m = map(int, sl.end.split(":"))
            assert m == 30 and 8 <= h <= 20
            assert (end_h * 60 + end_m - (h * 60 + m)) % 60 == 50
    by_id = {s.id: s for s in sections}
    linked_to = {}
    for lecture in (s for s in sections if s.kind == "lecture"):
        assert 1 <= len([c for c in lecture.children if by_id[c].kind == "practice"]) <= 3
        for child in lecture.children:
            assert by_id[child].kind != "lecture" and by_id[child].course_code == lecture.course_code
            linked_to.setdefault(child, []).append(lecture.id)
    assert any(len(v) == 2 for v in linked_to.values())
    assert any(s.kind == "lab" for s in sections)
    assert any(s.seats_left == 0 for s in sections) and any(1 <= s.seats_left <= 2 for s in sections)


def test_prerequisites_read_like_real_sdu_data():
    courses = load_demo().courses
    assert courses["INF352"].requires == ["INF202"]  # SDU may write the title instead of the code
    assert courses["INF361"].requires == ["INF201", "MAT201"]
    unread = [c.code for c in courses.values() if not c.prerequisites_known]
    assert unread == ["INF380"] and courses["INF380"].requisites_text == "Consent of the instructor"
    for c in courses.values():
        for req in c.requires:
            assert courses[req].semester < c.semester, f"{c.code} needs {req}"


# ---------- the term ----------

def test_default_term_is_live_and_the_next_one_is_a_preview(data):
    assert default_semester(data.rows) == 5
    listed = list_terms(data.rows, data.today, "demo")
    assert listed.default_term_id == "s5"
    s5, s6 = listed.terms
    assert (s5.mode, s5.label, s5.is_default, s5.in_window) == ("live", "Fall 2027 · Semester 5", True, True)
    assert (s6.mode, s6.label, s6.is_default, s6.in_window) == ("preview", "Spring 2028 · Semester 6", False, False)


def test_requirements_of_the_default_term(data, ctx):
    req = ctx.req
    assert [r.code for r in req.mandatory] == ["INF351", "INF352", "MAT351"]
    assert [r.code for r in req.slots] == [TECH, HUM]
    assert [r.code for r in req.retakes] == ["INF271"] and failed_codes(data.rows) == {"INF271"}
    assert not req.registered and not req.debts and not req.earlier and not req.ahead
    assert req.candidate_kind("INF271") == "retakes"


# ---------- the default plan ----------

def test_default_plan_builds_a_complete_timetable_without_conflicts(ctx):
    state = fresh_state()
    view = build_view(state, ctx, NOW, rebuild(state, ctx, NOW))
    assert [(c.code, c.status) for c in view.courses] == [("INF351", "available"), ("INF352", "available"), ("MAT351", "available")]
    assert view.credits == 14 and not view.unplaced and view.search_complete
    assert placed_codes(view) == {"INF351", "INF352", "MAT351"}
    assert not find_conflicts(held(state, ctx))
    assert {s.kind for s in held(state, ctx) if s.course_code == "INF352"} == {"lecture", "practice", "lab"}
    assert not [i for i in view.issues if i.severity == "blocking"]
    assert sorted(i.code for i in view.issues) == ["seats_unverified", "slot_unchosen", "slot_unchosen"]
    assert view.stage == "courses"
    assert view.next_actions == [f"choose_elective:{TECH}", f"choose_elective:{HUM}", "decide_retake:INF271"]
    assert [(c.code, c.kind) for c in view.candidates] == [("INF271", "retake")]


def test_every_default_section_has_seats(ctx):
    state = fresh_state()
    rebuild(state, ctx, NOW)
    assert all(s.seats_left > 0 for s in held(state, ctx))


def test_the_retake_goes_into_the_plan_and_the_timetable(ctx):
    result = planned(ctx, AddOp(code="INF271"))
    assert [(r.status, r.reason) for r in result.results] == [("applied", None)]
    assert [(a.code, a.source) for a in result.state.added] == [("INF271", "retake")]
    view = build_view(result.state, ctx, NOW, result.build)
    assert placed_codes(view) == {"INF271", "INF351", "INF352", "MAT351"} and view.credits == 19
    assert next(c for c in view.courses if c.code == "INF271").status == "retake"
    assert not find_conflicts(held(result.state, ctx))


# ---------- electives ----------

@pytest.mark.parametrize(("slot", "code"), [o for o in OPTIONS if o[1] != "INF373"])
def test_choosing_an_option_adds_it_to_a_conflict_free_timetable(ctx, slot, code):
    result = planned(ctx, ChooseElectiveOp(slot=slot, code=code))
    assert [r.status for r in result.results] == ["applied"]
    view = build_view(result.state, ctx, NOW, result.build)
    assert result.state.slot_choices == {slot: code}
    assert code in placed_codes(view) and not view.unplaced
    assert not find_conflicts(held(result.state, ctx))
    assert not [i for i in view.issues if i.severity == "blocking"]
    assert next(s for s in view.slots if s.code == slot).choice == code


def test_the_friday_option_fits_until_friday_is_a_hard_preference(ctx):
    chosen = planned(ctx, ChooseElectiveOp(slot=TECH, code="INF373"))
    assert "INF373" in placed_codes(build_view(chosen.state, ctx, NOW, chosen.build))
    practices = [s for s in ctx.courses["INF373"].sections if s.kind == "practice"]
    assert practices and all(sl.weekday == "fri" for s in practices for sl in s.slots)

    both = planned(ctx, ChooseElectiveOp(slot=TECH, code="INF373"), FRIDAY_HARD)
    outcome = both.build
    assert [(u.code, u.reason, u.filters) for u in outcome.unplaced] == [("INF373", "filtered", ["free_day:fri"])]
    relaxation = outcome.diagnostics.relaxations[0]
    assert (relaxation.kind, relaxation.ref, relaxation.cost) == ("free_day", "fri", 1)
    assert any(i.startswith("INF373-") for i in relaxation.section_ids)
    view = build_view(both.state, ctx, NOW, outcome)
    assert [(u.code, u.reason) for u in view.unplaced] == [("INF373", "filtered")]
    assert "INF373" not in placed_codes(view) and {"INF351", "INF352", "MAT351"} <= placed_codes(view)
    assert [(i.code, i.ref) for i in view.issues if i.code == "unplaced"] == [("unplaced", "INF373")]


def test_a_free_friday_is_possible_without_the_trap(ctx):
    result = planned(ctx, FRIDAY_HARD)
    view = build_view(result.state, ctx, NOW, result.build)
    assert not result.build.unplaced and "fri" not in view.timetable.metrics.days


def test_unknown_prerequisites_are_reported_not_called_open(ctx):
    result = planned(ctx, ChooseElectiveOp(slot=TECH, code="INF380"))
    assert result.results[0].status == "applied" and "can't confirm" in result.results[0].message
    view = build_view(result.state, ctx, NOW, result.build)
    assert next(c for c in view.courses if c.code == "INF380").status == "prereq_unknown"
    assert [(i.code, i.severity, i.ref) for i in view.issues if i.code == "prereq_unknown"] == [("prereq_unknown", "info", "INF380")]


def test_a_slot_already_chosen_in_the_portal_cart_counts_as_chosen(data):
    next(r for r in data.rows if r.code == TECH).selected_code = "INF361"
    ctx = context(data)
    state = fresh_state()
    view = build_view(state, ctx, NOW, rebuild(state, ctx, NOW))
    assert [(s.code, s.choice, s.choice_from) for s in view.slots] == [(TECH, "INF361", "portal"), (HUM, None, None)]
    assert "INF361" in placed_codes(view) and [i.ref for i in view.issues if i.code == "slot_unchosen"] == [HUM]


def test_semester_6_preview_lists_options_without_sections():
    data = load_demo()
    ctx6 = context(data, 6)
    facts = [option_facts(o, ctx6.courses[o.code], student=ctx6.student, planned=set(), interests=[],
                          curriculum=list(ctx6.courses.values()), plan_courses=[], timetable=[])
             for o in data.elective_options["INF4XX"]]
    view = rank("INF4XX", facts)
    assert [f.code for f in view.ranked] == ["INF457", "INF458"] and not any(f.has_sections for f in facts)
    assert [(f.code, f.reason) for f in view.unavailable] == [("INF456", "Needs INF361, which you haven't passed yet")]
    rejected = planned(ctx6, ChooseElectiveOp(slot="INF4XX", code="INF456"), state=fresh_state("s6"))
    assert [r.reason for r in rejected.results] == ["not_eligible"]
    chosen = planned(ctx6, ChooseElectiveOp(slot="INF4XX", code="INF458"), state=fresh_state("s6"))
    assert chosen.results[0].status == "applied" and chosen.build is None  # a preview term builds no timetable


def test_options_are_ranked_by_named_signals(data, ctx):
    state = fresh_state()
    rebuild(state, ctx, NOW)
    base = plan_courses(state, ctx)
    curriculum = list(ctx.courses.values())

    def facts(interests=(), prefs=None):
        return rank(TECH, [
            option_facts(o, ctx.courses.get(o.code), student=ctx.student, planned={c.code for c in base},
                         interests=list(interests), curriculum=curriculum, plan_courses=base,
                         timetable=state.timetable.section_ids, prefs=prefs)
            for o in data.elective_options[TECH]])

    plain = facts()
    assert [f.code for f in plain.ranked] == ["INF361", "INF372", "INF373", "INF380"] and not plain.unavailable
    ml = plain.ranked[0]
    assert ml.unlocks == ["INF456", "INF462"] and ml.fits_unchanged and ml.language == "English"
    assert [s.name for s in ml.signals] == ["fits_unchanged", "unlocks", "unlocks", "seats_open"]
    assert plain.ranked[-1].eligible is None
    assert facts(interests=["ai_ml"]).ranked[0].tags == ["ai_ml"]
    friday = facts(prefs=planned(ctx, FRIDAY_HARD).state.preferences)
    assert not next(f for f in friday.ranked if f.code == "INF373").fits


# ---------- locked courses ----------

def test_the_locked_semester_6_course_names_its_missing_prerequisite(data):
    ctx6 = context(data, 6)
    assert ctx6.term.mode == "preview" and not ctx6.live
    view = build_view(fresh_state("s6"), ctx6, NOW)
    locked = next(c for c in view.courses if c.code == "INF451")
    assert (locked.status, locked.reason) == ("locked", "Needs INF351, which you haven't passed yet")
    assert [(i.code, i.severity, i.ref) for i in view.issues if i.code == "not_eligible"] == [("not_eligible", "blocking", "INF451")]
    assert {c.code: c.status for c in view.courses if c.code != "INF451"} == {"INF453": "available", "INF454": "available"}
    assert view.timetable is None and not view.unplaced


def test_adding_the_locked_course_early_is_refused_with_the_reason(ctx):
    result = planned(ctx, AddOp(code="INF451"))
    assert not result.changed
    assert [(r.status, r.reason, r.message) for r in result.results] == [
        ("rejected", "not_eligible", "Needs INF351, which you haven't passed yet")]


# ---------- done ----------

def test_finalize_covers_every_course_of_the_plan(ctx):
    state = planned(ctx, ChooseElectiveOp(slot=TECH, code="INF361"), ChooseElectiveOp(slot=HUM, code="HUM352")).state
    new, result = finalize(state, ctx, confirmed=False, now=NOW)
    assert result.status == "done" and new.final is result.final
    rows = result.final.rows
    in_plan = {c.code for c in plan_courses(state, ctx)}
    assert {r.course_code for r in rows} == in_plan == {"INF351", "INF352", "MAT351", "INF361", "HUM352"}
    for code in in_plan:
        assert {r.kind for r in rows if r.course_code == code} == {s.kind for s in ctx.courses[code].sections}
    assert [r.seats_left for r in rows] == sorted(r.seats_left for r in rows)
    assert not any(r.registered for r in rows)
    assert all(b.seats_left > 0 for r in rows for b in r.backups)


def test_going_over_the_credit_guide_is_a_warning_that_never_blocks(ctx):
    result = planned(ctx, ChooseElectiveOp(slot=TECH, code="INF361"), ChooseElectiveOp(slot=HUM, code="HUM352"),
                     AddOp(code="INF271"))
    view = build_view(result.state, ctx, NOW, result.build)
    assert view.credits == 26 > view.credit_limit
    assert [(i.code, i.severity) for i in view.issues if i.code == "over_credit_limit"] == [("over_credit_limit", "warning")]
    _, asked = finalize(result.state, ctx, confirmed=False, now=NOW)
    assert (asked.status, [i.code for i in asked.issues]) == ("needs_confirmation", ["over_credit_limit"])
    assert finalize(result.state, ctx, confirmed=True, now=NOW)[1].status == "done"


# ---------- domain findings, kept visible as strict xfails ----------

@pytest.mark.xfail(strict=True, reason=(
    "eligibility.py:14 counts only passed courses, so a prerequisite that is 'IP' in an earlier semester locks "
    "the course with a blocking not_eligible; spec 4.2 says it counts conditionally (provisional, never blocking). "
    "Input: add_drop overlay, semester 6, INF451 needs INF351 (IP) -> locked + not_eligible"))
def test_a_prerequisite_in_progress_counts_conditionally():
    view = build_view(fresh_state("s6"), context(load_demo("add_drop"), 6), NOW)
    assert not [i for i in view.issues if i.code == "not_eligible" and i.ref == "INF451"]


@pytest.mark.xfail(strict=True, reason=(
    "plan.py:477 sync_registered only adds; spec 4.4 says a course whose row is no longer 'IP' leaves `registered`. "
    "Input: INF351/INF352 registered, then both rows are plain open rows again -> `registered` unchanged, "
    "the view lists them as mandatory/available, but the builder keeps them fixed and never places them"))
def test_a_dropped_course_leaves_registered():
    base = context(load_demo())
    state = planned(base, PinOp(section_id="INF351-01N"), PinOp(section_id="INF351-01P")).state
    state, _ = finalize(state, base, confirmed=True, now=NOW)
    state = sync_registered(state, context(load_demo("add_drop")))
    assert sorted(state.registered) == ["INF351", "INF352"]
    state = sync_registered(state, base)
    assert state.registered == {}


@pytest.mark.xfail(strict=True, reason=(
    "plan.py:299 drops the practice pins a new lecture pin contradicts, but not the lecture pin a new practice "
    "pin contradicts. Input: pin INF351-01N, then pin INF351-03P (not its child) -> both pins stay, no bundle "
    "satisfies them, INF351 is unplaced (filtered, pin:...). Pinning in the other order keeps only the lecture"))
def test_pinning_a_practice_the_pinned_lecture_does_not_link_leaves_the_course_placeable(ctx):
    result = planned(ctx, PinOp(section_id="INF351-01N"), PinOp(section_id="INF351-03P"))
    assert not result.build.unplaced


# ---------- overlays ----------

def test_friday_trap_leaves_no_friday_free_timetable():
    data = load_demo("friday_trap")
    ctx = context(data)
    result = planned(ctx, FRIDAY_HARD)
    assert [(u.code, u.reason, u.filters) for u in result.build.unplaced] == [("INF351", "filtered", ["free_day:fri"])]
    relaxation = result.build.diagnostics.relaxations[0]
    assert (relaxation.kind, relaxation.ref) == ("free_day", "fri") and relaxation.cost >= 1
    plain = rebuild(fresh_state(), ctx, NOW)
    assert not plain.unplaced and not plain.diagnostics


def test_seats_change_makes_a_held_section_full():
    base = context(load_demo())
    state = planned(base, ChooseElectiveOp(slot=TECH, code="INF361"), PinOp(section_id="INF361-01P")).state
    assert "INF361-01P" in state.timetable.section_ids

    ctx = context(load_demo("seats_change"))
    view = build_view(state, ctx, NOW)
    assert [(i.code, i.ref) for i in view.issues if i.code in ("section_full", "pinned_full")] == [("pinned_full", "INF361-01P")]
    new, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "repair_needed" and result.repair.reasons == {"INF361-01P": "full"}
    assert new.timetable == state.timetable and new.final is None  # a proposal is never applied by itself
    applied, outcome = apply_repair(new, result.repair.id, ctx, NOW)
    assert outcome.status == "applied" and "INF361-02P" in applied.timetable.section_ids
    assert "INF361-01P" not in applied.timetable.section_ids and applied.pins == ["INF361-02P"]


def test_sections_502_leaves_one_course_unplaced_and_builds_the_rest():
    ctx = context(load_demo("sections_502"))
    state = fresh_state()
    outcome = rebuild(state, ctx, NOW)
    view = build_view(state, ctx, NOW, outcome)
    assert [(u.code, u.reason) for u in outcome.unplaced] == [("INF352", "no_sections")]
    assert placed_codes(view) == {"INF351", "MAT351"}
    assert next(c for c in view.courses if c.code == "INF352").status == "no_sections"
    assert [(i.code, i.severity, i.ref) for i in view.issues if i.code == "no_sections"] == [("no_sections", "warning", "INF352")]


def test_incompatible_pair_never_fits_together():
    ctx = context(load_demo("incompatible_pair"))
    state = fresh_state()
    outcome = rebuild(state, ctx, NOW)
    view = build_view(state, ctx, NOW, outcome)
    assert outcome.diagnostics.incompatible_pairs == [("INF352", "MAT351")]
    assert [u.reason for u in outcome.unplaced] == ["conflict"]
    assert {u.code for u in outcome.unplaced} < {"INF352", "MAT351"}
    assert {d.code for d in outcome.diagnostics.drops} == {"INF352", "MAT351"}
    assert "INF351" in placed_codes(view) and len(placed_codes(view)) == 2
    assert [i.code for i in view.issues if i.code == "unplaced"] == ["unplaced"]


def test_add_drop_registers_part_of_the_semester_and_opens_a_later_row():
    base = context(load_demo())
    state = planned(base, ChooseElectiveOp(slot=TECH, code="INF361"), ChooseElectiveOp(slot=HUM, code="HUM352"),
                    PinOp(section_id="INF351-01N"), PinOp(section_id="INF351-01P")).state
    state, done = finalize(state, base, confirmed=True, now=NOW)
    assert done.status == "done"

    data = load_demo("add_drop")
    ctx = context(data)
    assert ctx.term.semester == 5 and ctx.live
    assert [r.code for r in ctx.req.registered] == ["INF351", "INF352"] and [r.code for r in ctx.req.mandatory] == ["MAT351"]
    assert [r.code for r in ctx.req.slots] == [TECH, HUM] and [r.code for r in ctx.req.ahead] == ["INF474"]
    assert [t.term_id for t in list_terms(data.rows, data.today, "demo").terms] == ["s5", "s6", "s7"]

    unknown = build_view(state, ctx, NOW)
    assert [i.ref for i in unknown.issues if i.code == "registered_section_unknown"] == ["INF351", "INF352"]

    state = sync_registered(state, ctx)
    assert sorted(state.registered) == ["INF351", "INF352"]
    assert {s.id for s in state.registered["INF351"]} == {"INF351-01N", "INF351-01P"}
    rebuild(state, ctx, NOW)
    view = build_view(state, ctx, NOW)
    assert not [i for i in view.issues if i.code in ("registered_section_unknown", "section_full", "pinned_full", "section_gone")]
    assert {c.code: c.status for c in view.courses if c.source == "registered"} == {"INF351": "registered", "INF352": "registered"}
    assert not find_conflicts(held(state, ctx))
    assert not {"INF351", "INF352"} & {s.course_code for s in held(state, ctx) if s.id in state.timetable.section_ids}

    state, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "done"  # INF351-01P is full, but the student already holds it
    registered_rows = [r for r in result.final.rows if r.registered]
    assert {r.course_code for r in registered_rows} == {"INF351", "INF352"} and all(not r.backups for r in registered_rows)
    assert all(not r.registered for r in result.final.rows if r.course_code not in ("INF351", "INF352"))

    added = planned(ctx, AddOp(code="INF474"), state=state)
    assert [(a.code, a.source) for a in added.state.added] == [("INF474", "ahead")]
    assert "INF474" in placed_codes(build_view(added.state, ctx, NOW, added.build))
    assert not find_conflicts(held(added.state, ctx))
