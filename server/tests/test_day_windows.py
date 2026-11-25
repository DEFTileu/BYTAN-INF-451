"""Per-day time windows and the dry-run preview: scoring, hard filters, the bias tie-break, the ops, the route."""

from itertools import product
from pathlib import Path

import pytest

from bytan import demo_v2
from bytan.db import SessionLocal
from bytan.domain.conflicts import find_conflicts
from bytan.domain.plan import slot_keys
from bytan.domain.state import PlanState
from bytan.domain.timetable import HardFilters, build_v2, bundles, measure
from bytan.plan_service import PlanService, describe_op
from bytan.schemas import (
    ChooseElectiveOp,
    Course,
    DayWindowInput,
    DayWindowPref,
    FreeDayPref,
    PinOp,
    PlanPreferences,
    RemoveOp,
    SetPreferencesOp,
    TimePref,
    UnpinOp,
)
from tests.assistant_v2 import make_account
from tests.planner_data import course, sec
from tests.test_domain_timetable_search import instance

OWNER = Path(__file__).resolve().parents[1] / "bytan" / "data" / "demo_owner.json"
PICK = {"Elective 2": "CSS216", "General education elective": "MDE162", "Elective 3": "INF345", "Elective 4": "INF376"}


def win(day, **kw):
    return DayWindowPref(day=day, **kw)


def two_mondays() -> Course:
    """A lecture on Tuesday and two practices on Monday; the 10:30 one sorts first by id."""
    return course("AAA", sec("AAA-01N", "lecture", 9, ("tue", "13:30", "14:20"), children=["AAA-01P", "AAA-02P"]),
                  sec("AAA-01P", "practice", 9, ("mon", "10:30", "11:20")),
                  sec("AAA-02P", "practice", 9, ("mon", "08:30", "09:20")))


def best(courses, prefs):
    outcome = build_v2(courses, prefs, limit=1, diagnose=False)
    return outcome, set(outcome.timetables[0].section_ids) if outcome.timetables else set()


def test_a_soft_window_costs_points_on_its_own_day_only():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"), ("tue", "08:30", "09:20")))
    prefs = PlanPreferences(day_windows=[win("mon", earliest_start="10:30")])
    penalty, breakdown, _ = measure(c.sections, [], prefs, {}, None)
    assert penalty == 3 and [(i.signal, i.count) for i in breakdown] == [("soft_early_start", 1)]
    assert measure(c.sections, [], PlanPreferences(day_windows=[win("wed", earliest_start="10:30")]), {}, None)[0] == 0


def test_a_window_bound_replaces_the_plan_wide_bound_for_its_day_and_only_that_bound():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"), ("tue", "08:30", "09:20")))
    wide = TimePref(time="10:30")
    own = PlanPreferences(earliest_start=wide, day_windows=[win("mon", earliest_start="08:00", latest_end="14:00")])
    assert measure(c.sections, [], own, {}, None)[0] == 3  # Tuesday only: Monday has its own earliest start
    no_bound = PlanPreferences(earliest_start=wide, day_windows=[win("mon", latest_end="14:00")])
    assert measure(c.sections, [], no_bound, {}, None)[0] == 6  # the window names no earliest start: the plan-wide one holds
    only_bias = PlanPreferences(earliest_start=wide, day_windows=[win("mon", bias="early")])
    assert [(i.signal, i.count) for i in measure(c.sections, [], only_bias, {}, None)[1]] == [("soft_early_start", 2)]


def test_a_hard_window_filters_the_sections_and_the_course_names_it():
    c = two_mondays()
    prefs = PlanPreferences(day_windows=[win("mon", earliest_start="10:00", hard=True)])
    assert HardFilters(prefs, set(), set()).section_violations(c.sections[2]) == {"day_window:mon"}
    _, ids = best([c], prefs)
    assert ids == {"AAA-01N", "AAA-01P"}
    tight = PlanPreferences(day_windows=[win("mon", earliest_start="12:00", hard=True)])
    outcome = build_v2([c], tight, limit=1)
    assert [(u.code, u.reason, u.filters) for u in outcome.unplaced] == [("AAA", "filtered", ["day_window:mon"])]
    relax = outcome.diagnostics.relaxations
    assert [(r.kind, r.ref, r.cost) for r in relax] == [("day_window", "mon", 1)]


def test_a_windows_own_bound_lifts_the_plan_wide_hard_time_on_its_day():
    c = two_mondays()
    plain = PlanPreferences(earliest_start=TimePref(time="12:00", hard=True))
    assert build_v2([c], plain, limit=1, diagnose=False).unplaced[0].filters == ["earliest_start"]
    lifted = PlanPreferences(earliest_start=TimePref(time="12:00", hard=True),
                             day_windows=[win("mon", earliest_start="08:00")])
    assert not build_v2([c], lifted, limit=1, diagnose=False).unplaced


def test_a_window_with_no_bounds_does_not_switch_off_the_plan_wide_times():
    c = two_mondays()
    prefs = PlanPreferences(earliest_start=TimePref(time="10:00", hard=True), day_windows=[win("mon", bias="early")])
    assert HardFilters(prefs, set(), set()).section_violations(c.sections[2]) == {"earliest_start"}  # AAA-02P, 08:30
    _, ids = best([c], prefs)
    assert ids == {"AAA-01N", "AAA-01P"}
    only_end = PlanPreferences(earliest_start=TimePref(time="10:00", hard=True), day_windows=[win("mon", latest_end="12:00")])
    assert HardFilters(only_end, set(), set()).section_violations(c.sections[2]) == {"earliest_start"}
    late_hard = PlanPreferences(latest_end=TimePref(time="11:00", hard=True), day_windows=[win("mon", earliest_start="08:00", hard=True)])
    assert HardFilters(late_hard, set(), set()).section_violations(c.sections[1]) == {"latest_end"}  # AAA-01P ends 11:20


def test_relaxing_a_plan_wide_time_does_not_count_a_day_whose_own_window_replaces_it():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"), children=["AAA-01P"]),
               sec("AAA-01P", "practice", 9, ("tue", "08:30", "09:20")))
    prefs = PlanPreferences(earliest_start=TimePref(time="10:00", hard=True),
                            day_windows=[win("mon", earliest_start="08:00")])
    blocker = course("BBB", sec("BBB-01N", "lecture", 9, ("wed", "08:30", "09:20")))
    outcome = build_v2([c, blocker], prefs, limit=1)
    relax = {r.kind: r for r in outcome.diagnostics.relaxations}
    assert relax["earliest_start"].cost == 2  # Tuesday and Wednesday; Monday has its own earliest start
    end = PlanPreferences(latest_end=TimePref(time="08:50", hard=True), day_windows=[win("mon", latest_end="12:00")])
    outcome = build_v2([c, blocker], end, limit=1)
    assert {r.kind: r.cost for r in outcome.diagnostics.relaxations}["latest_end"] == 2


def test_bias_moves_the_practice_earlier_or_later_and_shows_as_a_named_penalty():
    c = two_mondays()
    choices = {"AAA": bundles(c)}
    _, ids = best([c], PlanPreferences())
    assert ids == {"AAA-01N", "AAA-01P"}  # no wish: the first id wins
    early = PlanPreferences(day_windows=[win("mon", bias="early")])
    outcome, ids = best([c], early)
    assert ids == {"AAA-01N", "AAA-02P"}
    assert outcome.timetables[0].penalty == 0 and outcome.timetables[0].breakdown == []
    at_1030 = [s for s in c.sections if s.id in ("AAA-01N", "AAA-01P")]
    penalty, breakdown, _ = measure(at_1030, [], early, choices, None)
    assert (penalty, [(i.signal, i.weight, i.count) for i in breakdown]) == (2, [("early_bias", 1, 2)])
    late = PlanPreferences(day_windows=[win("mon", bias="late")])
    outcome, ids = best([c], late)
    assert ids == {"AAA-01N", "AAA-01P"} and outcome.timetables[0].penalty == 0
    at_0830 = [s for s in c.sections if s.id in ("AAA-01N", "AAA-02P")]
    assert [(i.signal, i.count) for i in measure(at_0830, [], late, choices, None)[1]] == [("late_bias", 2)]


def test_bias_counts_only_against_a_courses_own_best_pick_and_stops_at_the_cap():
    def far(code):
        return course(code, sec(f"{code}-01N", "lecture", 9, ("tue", "13:30", "14:20"), children=[f"{code}-01P", f"{code}-02P"]),
                      sec(f"{code}-01P", "practice", 9, ("mon", "08:30", "09:20")),
                      sec(f"{code}-02P", "practice", 9, ("mon", "16:30", "17:20")))
    a, b = far("AAA"), far("BBB")
    choices = {"AAA": bundles(a), "BBB": bundles(b)}
    prefs = PlanPreferences(day_windows=[win("mon", bias="early")])
    both_late = [s for s in a.sections + b.sections if s.id.endswith(("N", "02P"))]
    assert [(i.signal, i.count) for i in measure(both_late, [], prefs, choices, None)[1]] == [("early_bias", 2)]
    mixed = PlanPreferences(day_windows=[win("mon", bias="early"), win("tue", bias="late")])
    assert sum(i.count for i in measure(both_late, [], mixed, choices, None)[1]) <= 2
    both_early = [s for s in a.sections + b.sections if s.id.endswith(("N", "01P"))]
    assert measure(both_early, [], prefs, choices, None)[0] == 0


def test_bias_is_capped_for_the_whole_timetable_so_it_never_outweighs_a_free_day():
    def lecture(sid, *slots):
        return sec(sid, "lecture", 9, *slots)
    mon_tue_wed = [(d, "12:30", "13:20") for d in ("mon", "tue", "wed")]
    early = [(d, "08:30", "09:20") for d in ("mon", "tue", "wed", "fri")]
    c = course("BBB", lecture("BBB-01N", *mon_tue_wed), lecture("BBB-02N", *early))
    prefs = PlanPreferences(free_days=[FreeDayPref(day="fri")],
                            day_windows=[win(d, bias="early") for d in ("mon", "tue", "wed")])
    choices = {"BBB": bundles(c)}
    penalty, breakdown, _ = measure([c.sections[0]], [], prefs, choices, None)
    assert (penalty, [(i.signal, i.count) for i in breakdown]) == (2, [("early_bias", 2)])
    outcome, ids = best([c], prefs)
    assert ids == {"BBB-01N"} and outcome.timetables[0].penalty == 2  # the free Friday (4) would cost more


def test_bias_beats_a_gap_but_not_a_soft_early_start():
    c = two_mondays()
    soft_start = PlanPreferences(day_windows=[win("mon", earliest_start="10:00", bias="early")])
    outcome, ids = best([c], soft_start)
    assert ids == {"AAA-01N", "AAA-01P"} and outcome.timetables[0].penalty == 2  # 2 for the bias, not 3 for the early start


def exhaustive_best_penalty(courses, prefs):
    filters = HardFilters(prefs, set(), set())
    choices = {c.code: [b for b in bundles(c) if not filters.violations(c, b)] for c in courses}
    found = None
    for combo in product(*choices.values()):
        chosen = [s for b in combo for s in b]
        if find_conflicts(chosen):
            continue
        penalty = measure(chosen, [], prefs, choices, None)[0]
        found = penalty if found is None else min(found, penalty)
    return found


WINDOWS = [
    [win("mon", latest_end="12:30", bias="early")],
    [win("tue", earliest_start="10:30"), win("fri", latest_end="14:20", bias="late")],
    [win("mon", earliest_start="09:30", hard=True), win("wed", latest_end="13:20", bias="early")],
    [win("thu", bias="early"), win("mon", latest_end="11:30")],
]


@pytest.mark.parametrize("seed", range(24))
def test_the_search_with_day_windows_equals_exhaustive_search_on_the_total_penalty(seed):
    courses = instance(300 + seed, courses=3 + seed % 2, lectures=2, practices=2)
    prefs = PlanPreferences(day_windows=WINDOWS[seed % len(WINDOWS)], minimize_gaps=seed % 3 != 0)
    expected = exhaustive_best_penalty(courses, prefs)
    outcome = build_v2(courses, prefs, limit=1, diagnose=False)
    assert outcome.search_complete
    if expected is None or outcome.unplaced:
        return
    assert outcome.timetables[0].penalty == expected


def test_old_stored_state_and_preferences_without_day_windows_still_load():
    assert PlanPreferences.model_validate({"free_days": [], "minimize_gaps": True}).day_windows == []
    state = PlanState(term_id="s5").model_dump(mode="json")
    del state["preferences"]["day_windows"]
    assert PlanState.model_validate(state).preferences.day_windows == []


def test_day_window_input_times_are_normalized_and_validated_by_the_op():
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        view = service.view("s5")
        ops = [SetPreferencesOp(day_windows=[
            DayWindowInput(day="mon", earliest_start="8", latest_end="14.00", bias="early"),
            DayWindowInput(day="tue", latest_end="9:30"),
            DayWindowInput(day="mon", latest_end="10:30", hard=True)])]
        out = service.apply("s5", ops, "student", view.version)
        assert [r.status for r in out.results] == ["applied"]
        assert [w.model_dump() for w in out.view.preferences.day_windows] == [
            {"day": "mon", "earliest_start": None, "latest_end": "10:30", "hard": True, "bias": None},
            {"day": "tue", "earliest_start": None, "latest_end": "09:30", "hard": False, "bias": None}]
        assert describe_op(ops[0]).params["day_windows"] == "mon:08:00-14:00+early,tue:-09:30,mon:-10:30:hard"
        bad = service.apply("s5", [SetPreferencesOp(day_windows=[DayWindowInput(day="mon", latest_end="25:00")])],
                            "student", out.view.version)
        assert [(r.status, r.reason) for r in bad.results] == [("rejected", "invalid_time")]
        backwards = DayWindowInput(day="mon", earliest_start="14:00", latest_end="10.30")
        bad = service.apply("s5", [SetPreferencesOp(day_windows=[backwards])], "student", out.view.version)
        assert [(r.status, r.reason) for r in bad.results] == [("rejected", "invalid_time")]
        same = DayWindowInput(day="mon", earliest_start="10", latest_end="10:00")
        assert service.apply("s5", [SetPreferencesOp(day_windows=[same])], "student", out.view.version).results[0].status == "applied"
        cleared = service.apply("s5", [SetPreferencesOp(clear=["day_windows"])], "student", None)
        assert cleared.view.preferences.day_windows == []


@pytest.fixture
def owner(monkeypatch):
    monkeypatch.setattr(demo_v2, "DATA", OWNER)
    return demo_v2.load_demo()


def choose_four(service, owner, gaps=True, windows=None):
    """One batch, so the timetable is built fresh: a rebuild after later ops keeps placed sections (weight 5)."""
    open5 = [r for r in owner.rows if r.semester == 5 and r.is_slot and r.grade is None]
    ops = [ChooseElectiveOp(slot=k, code=PICK[r.slot_group]) for k, r in slot_keys(open5).items()]
    ops.append(SetPreferencesOp(minimize_gaps=gaps, day_windows=windows))
    return service.apply("s5", ops, "student", None)


def mde162(view):
    return sorted(i for i in view.timetable.section_ids if i.startswith("MDE162-") and i.endswith("P"))


MONDAY = [DayWindowInput(day="mon", latest_end="14:00", bias="early")]


def test_a_monday_window_with_an_early_bias_puts_the_practice_at_08_30_on_the_owner_demo(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        plain = choose_four(service, owner)  # minimize_gaps on
        assert mde162(plain.view) == ["MDE162-04P"]
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        out = choose_four(service, owner, windows=MONDAY)
        assert mde162(out.view) == ["MDE162-08P"]
        assert {i.signal for i in out.view.timetable.breakdown} >= {"soft_late_end", "gap"}
        assert "early_bias" not in {i.signal for i in out.view.timetable.breakdown}


def test_a_change_of_wishes_rebuilds_fresh_and_moves_a_placed_section(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        first = choose_four(service, owner)
        assert mde162(first.view) == ["MDE162-04P"]
        out = service.apply("s5", [SetPreferencesOp(day_windows=MONDAY)], "student", first.view.version)
        assert mde162(out.view) == ["MDE162-08P"]
        # Any other op is sticky again: removing a course leaves MDE162 where it is.
        after = service.apply("s5", [RemoveOp(code="INF376")], "student", out.view.version)
        assert [r.status for r in after.results] == ["applied"] and mde162(after.view) == ["MDE162-08P"]


def test_a_pin_set_before_the_change_of_wishes_survives_it(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        first = choose_four(service, owner)
        pinned = service.apply("s5", [PinOp(section_id="MDE162-04P")], "student", first.view.version)
        out = service.apply("s5", [SetPreferencesOp(day_windows=MONDAY)], "student", pinned.view.version)
        assert [r.status for r in out.results] == ["applied"] and mde162(out.view) == ["MDE162-04P"]


def pinned_then_free(service, owner, **wishes):
    """MDE162-04P pinned in a plan whose fresh optimum is 08P (Monday early bias, gaps on), then unpinned."""
    open5 = [r for r in owner.rows if r.semester == 5 and r.is_slot and r.grade is None]
    ops = [ChooseElectiveOp(slot=k, code=PICK[r.slot_group]) for k, r in slot_keys(open5).items()]
    ops += [SetPreferencesOp(**{"day_windows": MONDAY, **wishes}), PinOp(section_id="MDE162-04P")]
    first = service.apply("s5", ops, "student", None)
    assert mde162(first.view) == ["MDE162-04P"]
    return service.apply("s5", [UnpinOp(section_id="MDE162-04P")], "student", first.view.version)


def test_an_op_that_is_not_a_change_of_wishes_keeps_the_placed_sections_even_if_a_fresh_build_differs(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        unpinned = pinned_then_free(service, owner)
        assert [r.status for r in unpinned.results] == ["applied"]
        assert mde162(unpinned.view) == ["MDE162-04P"]  # a fresh build would say 08P (see the test above)
        removed = service.apply("s5", [RemoveOp(code="INF376")], "student", unpinned.view.version)
        assert [r.status for r in removed.results] == ["applied"] and mde162(removed.view) == ["MDE162-04P"]


def test_a_change_of_interests_alone_stays_sticky_but_a_change_that_is_scored_rebuilds_fresh(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        unpinned = pinned_then_free(service, owner)
        liked = service.apply("s5", [SetPreferencesOp(interests=["ai_ml"])], "student", unpinned.view.version)
        assert [r.status for r in liked.results] == ["applied"] and mde162(liked.view) == ["MDE162-04P"]
        scored = service.apply("s5", [SetPreferencesOp(prefer_instructors=["Nobody At All"])], "student", liked.view.version)
        assert [r.status for r in scored.results] == ["applied"] and mde162(scored.view) == ["MDE162-08P"]


def test_listing_the_same_wishes_in_another_order_is_no_change_and_keeps_the_timetable(owner):
    quiet = DayWindowInput(day="tue", latest_end="20:00")
    wishes = dict(free_days=[FreeDayPref(day="sat"), FreeDayPref(day="wed")], prefer_instructors=["Zed Nobody", "adam nobody"])
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        unpinned = pinned_then_free(service, owner, **{**wishes, "day_windows": [*MONDAY, quiet]})
        assert mde162(unpinned.view) == ["MDE162-04P"]
        version = unpinned.view.version
        stored = unpinned.view.preferences
        assert [f.day for f in stored.free_days] == ["wed", "sat"] and [w.day for w in stored.day_windows] == ["mon", "tue"]
        assert stored.prefer_instructors == ["adam nobody", "Zed Nobody"]
        for reordered in (
            {"free_days": [FreeDayPref(day="wed"), FreeDayPref(day="sat")]},
            {"prefer_instructors": ["adam nobody", "Zed Nobody", "zed nobody"]},
            {"day_windows": [quiet, *MONDAY]},
        ):
            out = service.apply("s5", [SetPreferencesOp(**reordered)], "student", None)
            assert [r.status for r in out.results] == ["unchanged"], reordered
            assert mde162(out.view) == ["MDE162-04P"] and out.view.version == version


def test_preview_returns_the_result_of_apply_and_leaves_the_stored_plan_untouched(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        choose_four(service, owner)
        before = service.view("s5")
        preview = service.preview("s5", [PinOp(section_id="MDE162-08P")], "student")
        assert [r.status for r in preview.results] == ["applied"]
        assert "MDE162-08P" in preview.view.timetable.section_ids
        assert preview.view.version == before.version + 1
        after = service.view("s5")
        assert after.model_dump() == before.model_dump()
        assert after.version == before.version and "MDE162-08P" not in after.timetable.section_ids
        applied = service.apply("s5", [PinOp(section_id="MDE162-08P")], "student", before.version)
        assert applied.view.timetable.section_ids == preview.view.timetable.section_ids
        assert applied.diff == preview.diff


def test_preview_route_ignores_expected_version_and_saves_nothing(signed_in):
    base = signed_in.get("/api/plan").json()
    body = {"expected_version": 999, "ops": [{"op": "set_preferences",
                                              "day_windows": [{"day": "mon", "latest_end": "14", "bias": "early"}]}]}
    response = signed_in.post("/api/plan/preview", json=body)
    assert response.status_code == 200
    assert response.json()["view"]["preferences"]["day_windows"] == [
        {"day": "mon", "earliest_start": None, "latest_end": "14:00", "hard": False, "bias": "early"}]
    assert signed_in.get("/api/plan").json() == base
    assert signed_in.post("/api/plan/preview", json={"expected_version": 1, "ops": []}).status_code == 422
