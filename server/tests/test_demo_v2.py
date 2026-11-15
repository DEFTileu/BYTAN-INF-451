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
from bytan.domain.term import (
    default_semester,
    failed_codes,
    list_terms,
    make_term,
    requirements,
)
from bytan.schemas import (
    AddOp,
    ChooseElectiveOp,
    DismissRepairOp,
    FreeDayPref,
    PinOp,
    SetPreferencesOp,
    SetRegisteredOp,
)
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
    slots = [r for r in data.rows if r.is_slot]
    expected = {(sem, key) for sem in {r.semester for r in slots} for key in slot_keys([r for r in slots if r.semester == sem])}
    assert set(data.elective_options) == expected == {(5, TECH), (5, HUM), (6, "INF4XX")}
    assert [len(data.elective_options[5, k]) for k in (TECH, HUM)] == [4, 3]
    assert [o.code for k in (TECH, HUM) for o in data.elective_options[5, k] if o.language == "English"] == ["INF361"]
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
             for o in data.elective_options[6, "INF4XX"]]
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
            for o in data.elective_options[5, TECH]])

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


def test_a_preview_term_cannot_be_finalized(data):
    ctx6 = context(data, 6)
    state, result = finalize(fresh_state("s6"), ctx6, confirmed=True, now=NOW)
    assert (result.status, [(i.code, i.severity, i.ref) for i in result.issues]) == ("blocked", [("preview_term", "blocking", "s6")])
    assert state.final is None


def test_a_provisional_prerequisite_blocks_neither_choosing_nor_done(data):
    inf202 = next(r for r in data.rows if r.code == "INF202")  # INF352 needs it
    inf202.grade, inf202.passed, inf202.in_progress = "IP", False, True
    ctx = context(data)
    chosen = planned(ctx, ChooseElectiveOp(slot=TECH, code="INF361"), ChooseElectiveOp(slot=HUM, code="HUM352"))
    view = build_view(chosen.state, ctx, NOW, chosen.build)
    inf352 = next(c for c in view.courses if c.code == "INF352")
    assert (inf352.status, inf352.provisional_for) == ("provisional", ["INF202"]) and "INF352" in placed_codes(view)
    assert not [i for i in view.issues if i.severity == "blocking"]
    done = finalize(chosen.state, ctx, confirmed=False, now=NOW)[1]
    assert done.status == "done" and "INF352" in {r.course_code for r in done.final.rows}


def test_a_course_missing_from_the_stored_timetable_is_reported_as_not_built(ctx):
    view = build_view(fresh_state(), ctx, NOW)  # nothing was built yet: the stored timetable is empty
    assert [(u.code, u.reason) for u in view.unplaced] == [("INF351", "not_built"), ("INF352", "not_built"), ("MAT351", "not_built")]
    assert [i.ref for i in view.issues if i.code == "unplaced"] == ["INF351", "INF352", "MAT351"]


def test_a_section_that_vanished_stays_in_the_checklist_as_a_gap():
    base = context(load_demo())
    state = planned(base, ChooseElectiveOp(slot=TECH, code="INF361"), PinOp(section_id="INF361-01P")).state
    data = load_demo()
    data.courses["INF361"].sections = [s for s in data.courses["INF361"].sections if s.id != "INF361-01P"]
    ctx = context(data)
    assert [(i.code, i.ref) for i in build_view(state, ctx, NOW).issues if i.code.startswith("section_")] == [("section_gone", "INF361-01P")]

    asked, result = finalize(state, ctx, confirmed=True, now=NOW)
    assert result.status == "repair_needed" and result.repair.reasons == {"INF361-01P": "gone"}
    kept = apply_ops(asked, [DismissRepairOp(proposal_id=result.repair.id)], ctx, "student", NOW).state
    assert finalize(kept, ctx, confirmed=False, now=NOW)[1].status == "needs_confirmation"
    final = finalize(kept, ctx, confirmed=True, now=NOW)[1].final
    assert [(r.section_id, r.course_code, r.kind) for r in final.rows if r.gone] == [("INF361-01P", "INF361", "practice")]


# ---------- spec decisions of 2026-11-15 ----------

def test_a_prerequisite_in_progress_counts_conditionally():
    data = load_demo("add_drop")
    ctx6 = context(data, 6)
    assert ctx6.term.mode == "preview"
    view = build_view(fresh_state("s6"), ctx6, NOW)
    course = next(c for c in view.courses if c.code == "INF451")
    assert (course.status, course.reason_code, course.provisional_for) == ("provisional", "provisional", ["INF351"])
    assert course.reason == "Open to you if you pass INF351"
    assert not [i for i in view.issues if i.code == "not_eligible"]  # provisional never blocks


def test_a_prerequisite_that_is_not_in_progress_still_locks(data):
    view = build_view(fresh_state("s6"), context(data, 6), NOW)
    assert next(c for c in view.courses if c.code == "INF451").status == "locked"


def test_a_dropped_course_leaves_registered():
    base = context(load_demo())
    state = planned(base, PinOp(section_id="INF351-01N"), PinOp(section_id="INF351-01P")).state
    state, _ = finalize(state, base, confirmed=True, now=NOW)

    registered = sync_registered(state, context(load_demo("add_drop")), NOW)
    assert sorted(registered.registered) == ["INF351", "INF352"]
    assert {r.section_id for r in registered.final.rows if r.registered} == {
        s.id for secs in registered.registered.values() for s in secs}

    dropped = sync_registered(registered, base, NOW)
    assert dropped.registered == {} and dropped.version == registered.version + 1
    view = build_view(dropped, base, NOW)
    assert {c.code: (c.status, c.source) for c in view.courses} == {
        "INF351": ("available", "mandatory"), "INF352": ("available", "mandatory"), "MAT351": ("available", "mandatory")}
    assert placed_codes(view) == {"INF351", "INF352", "MAT351"} and not view.unplaced
    assert not find_conflicts(held(dropped, base))
    assert dropped.final and not any(r.registered for r in dropped.final.rows) and not dropped.final.outdated
    assert sync_registered(dropped, base, NOW) is dropped


@pytest.mark.parametrize(("first", "second", "kept"), [
    ("INF351-01N", "INF351-03P", ["INF351-03P"]),  # 03P is not a child of 01N: the newer pin wins
    ("INF351-03P", "INF351-01N", ["INF351-01N"]),  # and the same in the other order
    ("INF351-01N", "INF351-02P", ["INF351-01N", "INF351-02P"]),  # a linked pair is kept
    ("INF351-02P", "INF351-01N", ["INF351-02P", "INF351-01N"]),
])
def test_a_pin_that_the_other_pin_cannot_link_to_replaces_it_in_both_orders(ctx, first, second, kept):
    result = planned(ctx, PinOp(section_id=first), PinOp(section_id=second))
    assert [r.status for r in result.results] == ["applied", "applied"]
    assert result.state.pins == kept
    assert not result.build.unplaced
    held_ids = set(result.state.timetable.section_ids)
    assert set(kept) <= held_ids and not find_conflicts(held(result.state, ctx))


def test_the_student_corrects_the_sections_they_are_registered_in():
    ctx = context(load_demo("add_drop"))
    unknown = sync_registered(fresh_state(), ctx, NOW)  # no checklist or timetable to take the sections from
    assert unknown.registered == {}
    assert [i.ref for i in build_view(unknown, ctx, NOW).issues if i.code == "registered_section_unknown"] == ["INF351", "INF352"]

    fixed = planned(ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-03N", "INF351-04P"]),
                    SetRegisteredOp(code="INF352", section_ids=["INF352-01N", "INF352-01P", "INF352-01L"]), state=unknown)
    assert [r.status for r in fixed.results] == ["applied", "applied"]
    view = build_view(fixed.state, ctx, NOW, fixed.build)
    assert not [i for i in view.issues if i.code == "registered_section_unknown"]
    assert view.registered == {"INF351": ["INF351-03N", "INF351-04P"], "INF352": ["INF352-01N", "INF352-01P", "INF352-01L"]}
    assert placed_codes(view) >= {"MAT351"} and not find_conflicts(held(fixed.state, ctx))
    wrong = planned(ctx, SetRegisteredOp(code="INF351", section_ids=["INF351-03N", "INF351-01P"]), state=fixed.state)
    assert [(r.status, r.reason) for r in wrong.results] == [("rejected", "not_a_bundle")]  # 01P is not linked to 03N


# ---------- domain findings, kept visible as strict xfails ----------

def _registered_through_the_slot(data):
    """The portal shows the technical-elective slot as 'IP' with INF361 selected: the student takes INF361."""
    slot = next(r for r in data.rows if r.code == TECH)
    slot.grade, slot.passed, slot.in_progress, slot.selected_code, slot.choosable = "IP", False, True, "INF361", False
    return data


@pytest.mark.xfail(strict=True, raises=AssertionError, reason=(
    "plan.py:230 _provisional() collects r.code of the 'IP' rows, which for an 'IP' slot row is the slot code "
    "(INF3XX), not the selected course. Spec 4.2: a prerequisite taken now counts provisionally. "
    "Input: slot INF3XX is IP with selected_code INF361, semester 6, choose_elective INF4XX=INF456 "
    "(needs INF361) -> rejected not_eligible 'Needs INF361, which you haven't passed yet'; expected applied, provisional"))
def test_a_prerequisite_taken_through_a_slot_counts_conditionally(data):
    ctx6 = context(_registered_through_the_slot(data), 6)
    result = planned(ctx6, ChooseElectiveOp(slot="INF4XX", code="INF456"), state=fresh_state("s6"))
    assert [(r.status, r.reason) for r in result.results] == [("applied", None)]


@pytest.mark.xfail(strict=True, raises=AssertionError, reason=(
    "plan.py:181-182 composition() builds the registered entry of an 'IP' slot row from the slot row's own "
    "title and credits ('Technical Elective', 4) instead of the selected course's. "
    "Input: slot INF3XX is IP with selected_code INF361 -> PlanCourse(code='INF361', title='Technical Elective'); "
    "expected 'Machine Learning'. The credits only agree here because the slot and the course are both 4"))
def test_a_registered_slot_course_is_shown_under_its_own_title(data):
    ctx = context(_registered_through_the_slot(data))
    view = build_view(fresh_state(), ctx, NOW)
    registered = next(c for c in view.courses if c.source == "registered")
    assert (registered.code, registered.title) == ("INF361", "Machine Learning")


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

    assert default_semester(data.rows) == 5 and list_terms(data.rows, data.today, "demo").default_term_id == "s5"  # an IP semester with open rows
    state = sync_registered(state, ctx, NOW)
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


# ---------- the same journey through the real routes, as a demo (email) account ----------

def ids_of(view):
    return {c["code"] for c in view["courses"]}


def test_terms_of_a_demo_account(signed_in):
    body = signed_in.get("/api/terms").json()
    assert body["default_term_id"] == "s5"
    assert [(t["term_id"], t["mode"], t["is_default"], t["source"]) for t in body["terms"]] == [
        ("s5", "live", True, "demo"), ("s6", "preview", False, "demo")]
    assert [t["label"] for t in body["terms"]] == ["Fall 2027 · Semester 5", "Spring 2028 · Semester 6"]


def test_plan_of_a_demo_account_is_served_from_demo_v2_not_503(signed_in):
    response = signed_in.get("/api/plan?term=s5")
    assert response.status_code == 200
    view = response.json()
    assert (view["term"]["term_id"], view["term"]["mode"], view["version"], view["stage"]) == ("s5", "live", 0, "courses")
    assert ids_of(view) == {"INF351", "INF352", "MAT351"} and view["credits"] == 14 and view["credit_limit"] == 21
    assert view["timetable"]["section_ids"] and view["unplaced"] == [] and view["can_undo"] is False
    assert signed_in.get("/api/plan").json() == view  # no ?term= means the default one, and it is stored, not rebuilt
    assert view["next_actions"] == [f"choose_elective:{TECH}", f"choose_elective:{HUM}", "decide_retake:INF271"]


def test_preview_plan_has_no_timetable_over_http(signed_in):
    view = signed_in.get("/api/plan?term=s6").json()
    assert view["term"]["mode"] == "preview" and view["timetable"] is None and view["unplaced"] == []
    locked = next(c for c in view["courses"] if c["code"] == "INF451")
    assert (locked["status"], locked["reason"]) == ("locked", "Needs INF351, which you haven't passed yet")
    result = signed_in.post("/api/plan/finalize?term=s6", json={"confirmed": True}).json()["result"]
    assert result["status"] == "blocked" and [i["code"] for i in result["issues"]] == ["preview_term"]


def test_electives_of_a_slot_come_from_the_options_of_its_own_semester(signed_in):
    technical = signed_in.get(f"/api/plan/electives/{TECH}?term=s5")
    assert technical.status_code == 200
    body = technical.json()
    assert body["slot"] == TECH
    assert [f["code"] for f in body["ranked"]] == ["INF361", "INF372", "INF373", "INF380"] and body["unavailable"] == []
    assert [f["code"] for f in signed_in.get(f"/api/plan/electives/{HUM}?term=s5").json()["ranked"]] == ["HUM351", "HUM352", "HUM353"]
    spring = signed_in.get("/api/plan/electives/INF4XX?term=s6").json()
    assert [f["code"] for f in spring["ranked"]] == ["INF457", "INF458"]
    assert [(f["code"], f["reason_code"]) for f in spring["unavailable"]] == [("INF456", "missing_prereq")]
    assert signed_in.get("/api/plan/electives/INF4XX?term=s5").status_code == 404  # the slot is not open in s5
    assert signed_in.get("/api/plan/electives/NOPE?term=s5").status_code == 404


def test_choose_an_elective_then_undo_it(signed_in):
    before = signed_in.get("/api/plan?term=s5").json()
    chosen = signed_in.post("/api/plan/ops?term=s5", json={
        "expected_version": before["version"], "ops": [{"op": "choose_elective", "slot": TECH, "code": "INF361"}]})
    assert chosen.status_code == 200
    body = chosen.json()
    assert [(r["status"], r["reason"]) for r in body["results"]] == [("applied", None)]
    view = body["view"]
    assert view["version"] == before["version"] + 1 and view["can_undo"] is True
    assert next(s for s in view["slots"] if s["code"] == TECH)["choice"] == "INF361"
    assert "INF361" in ids_of(view) and view["unplaced"] == []
    assert body["diff"]["courses_added"] == ["INF361"] and body["diff"]["credits_after"] == 18
    assert any(i.startswith("INF361-") for i in body["diff"]["sections_added"])
    assert [i["code"] for i in view["issues"] if i["severity"] == "blocking"] == []
    assert signed_in.get("/api/plan?term=s5").json()["version"] == view["version"]  # stored, not only returned

    undone = signed_in.post("/api/plan/undo?term=s5")
    assert undone.status_code == 200
    back = undone.json()["view"]
    assert back["version"] == view["version"] + 1 and back["can_undo"] is False
    assert "INF361" not in ids_of(back) and next(s for s in back["slots"] if s["code"] == TECH)["choice"] is None
    assert back["timetable"]["section_ids"] == before["timetable"]["section_ids"]
    again = signed_in.post("/api/plan/undo?term=s5")
    assert again.status_code == 409 and again.json()["error"] == "nothing_to_undo"


def test_done_asks_about_the_warnings_then_gives_a_checklist_of_the_whole_plan(signed_in):
    ops = [{"op": "choose_elective", "slot": TECH, "code": "INF361"}, {"op": "choose_elective", "slot": HUM, "code": "HUM352"},
           {"op": "add", "code": "INF271"}]
    edited = signed_in.post("/api/plan/ops?term=s5", json={"expected_version": 0, "ops": ops}).json()
    assert [r["status"] for r in edited["results"]] == ["applied"] * 3
    view = edited["view"]
    assert view["credits"] == 26 > view["credit_limit"] and view["unplaced"] == []

    asked = signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": False})
    assert asked.status_code == 200
    result = asked.json()["result"]
    assert result["status"] == "needs_confirmation" and [i["code"] for i in result["issues"]] == ["over_credit_limit"]
    assert result["final"] is None and asked.json()["view"]["final"] is None and asked.json()["view"]["version"] == view["version"]

    done = signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": True, "expected_version": view["version"]})
    assert done.status_code == 200
    final = done.json()["result"]
    assert final["status"] == "done" and done.json()["view"]["stage"] == "final"
    rows = final["final"]["rows"]
    in_plan = ids_of(done.json()["view"])
    assert in_plan == {"INF351", "INF352", "MAT351", "INF361", "HUM352", "INF271"}
    assert {r["course_code"] for r in rows} == in_plan
    assert sorted(r["section_id"] for r in rows) == sorted(done.json()["view"]["timetable"]["section_ids"])
    assert not any(r["registered"] or r["gone"] for r in rows)
    assert [r["seats_left"] for r in rows] == sorted(r["seats_left"] for r in rows)  # the tightest one is first

    ticked = signed_in.put("/api/plan/checklist?term=s5", json={"done": [rows[0]["section_id"]]}).json()
    assert ticked["final"]["done"] == [rows[0]["section_id"]] and ticked["stage"] == "final"


def test_a_stale_version_answers_409_with_the_current_plan(signed_in):
    first = signed_in.post("/api/plan/ops?term=s5", json={
        "expected_version": 0, "ops": [{"op": "choose_elective", "slot": HUM, "code": "HUM351"}]}).json()["view"]
    stale = signed_in.post("/api/plan/ops?term=s5", json={
        "expected_version": 0, "ops": [{"op": "choose_elective", "slot": TECH, "code": "INF361"}]})
    assert stale.status_code == 409
    body = stale.json()
    assert body["error"] == "version_conflict" and body["view"]["version"] == first["version"]
    assert "HUM351" in ids_of(body["view"]) and "INF361" not in ids_of(body["view"])  # the stale batch was not applied
    assert signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": True, "expected_version": 0}).status_code == 409
    assert signed_in.get("/api/plan?term=s5").json()["version"] == first["version"]
