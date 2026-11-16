from bytan.domain.conflicts import find_conflicts
from bytan.domain.timetable import backups, build_v2, bundles, propose_repair
from bytan.schemas import FreeDayPref, PlanPreferences, TimePref
from tests.planner_data import course, sec, sem5_courses

C = sem5_courses()


def sections_of(*codes):
    return {s.id: s for code in codes for s in C[code].sections}


def ids(outcome, i=0):
    return outcome.timetables[i].section_ids


# ---------- bundles (§4.3) ----------

def test_a_practice_not_linked_to_the_lecture_never_appears_with_it():
    picks = {tuple(s.id for s in b) for b in bundles(C["INF351"])}
    assert picks == {("INF351-01N", "INF351-01P"), ("INF351-01N", "INF351-02P"), ("INF351-02N", "INF351-03P")}
    out = build_v2([C["INF351"]], PlanPreferences(), mode="alternatives", limit=3)
    for t in out.timetables:
        assert not {"INF351-01N", "INF351-03P"} <= set(t.section_ids)
        assert not {"INF351-02N", "INF351-01P"} <= set(t.section_ids)


def test_one_practice_linked_to_two_lectures_pairs_with_both():
    shared = sec("AAA-01P", "practice", 9, ("wed", "10:30", "11:20"))
    c = course("AAA",
               sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20"), children=["AAA-01P"]),
               sec("AAA-02N", "lecture", 9, ("tue", "10:30", "11:20"), children=["AAA-01P"]),
               shared)
    assert {tuple(s.id for s in b) for b in bundles(c)} == {("AAA-01N", "AAA-01P"), ("AAA-02N", "AAA-01P")}


def test_without_links_any_lecture_and_practice_combine():
    c = C["INF351"].model_copy(update={"links_known": False})
    assert len(bundles(c)) == 2 * 3


def test_a_lecture_with_no_linked_practice_gives_no_bundle():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20")),
               sec("AAA-01P", "practice", 9, ("wed", "10:30", "11:20")))
    assert bundles(c) == []
    assert build_v2([c], PlanPreferences()).unplaced[0].reason == "no_sections"


# ---------- preferences ----------

def test_hard_free_day_filters_and_soft_free_day_only_costs():
    hard = PlanPreferences(free_days=[FreeDayPref(day="wed", hard=True), FreeDayPref(day="fri", hard=True)])
    out = build_v2([C["INF351"]], hard)
    assert ids(out) == ["INF351-02N", "INF351-03P"]
    soft = PlanPreferences(free_days=[FreeDayPref(day="mon", hard=False)], minimize_gaps=False)
    out = build_v2([C["INF351"]], soft)
    assert ids(out) == ["INF351-02N", "INF351-03P"]  # avoids Monday at a cost
    worst = build_v2([C["INF351"], C["MAT351"]], soft)
    item = next(p for p in worst.timetables[0].breakdown if p.signal == "soft_free_day")
    assert (item.weight, item.count) == (4, 1)


def test_hard_earliest_start_filters_and_soft_one_costs_three_per_day():
    early = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"), ("tue", "08:30", "09:20")))
    late = course("BBB", sec("BBB-01N", "lecture", 9, ("wed", "12:30", "13:20")))
    hard = PlanPreferences(earliest_start=TimePref(time="10:00", hard=True))
    out = build_v2([early, late], hard)
    assert [(u.code, u.reason, u.filters) for u in out.unplaced] == [("AAA", "filtered", ["earliest_start"])]
    assert ids(out) == ["BBB-01N"]
    soft = PlanPreferences(earliest_start=TimePref(time="10:00", hard=False))
    t = build_v2([early, late], soft).timetables[0]
    item = next(p for p in t.breakdown if p.signal == "soft_early_start")
    assert (item.weight, item.count) == (3, 2) and t.penalty == 6


def test_latest_end_hard_and_soft():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "17:30", "18:20")),
               sec("AAA-02N", "lecture", 9, ("tue", "10:30", "11:20")))
    assert ids(build_v2([c], PlanPreferences(latest_end=TimePref(time="17:00", hard=True)))) == ["AAA-02N"]
    only_late = course("BBB", sec("BBB-01N", "lecture", 9, ("mon", "17:30", "18:20")))
    t = build_v2([only_late], PlanPreferences(latest_end=TimePref(time="17:00"))).timetables[0]
    assert [(p.signal, p.weight, p.count) for p in t.breakdown] == [("soft_late_end", 2, 1)]


def test_avoided_instructor_is_a_hard_filter_and_preferred_one_a_bonus():
    avoid = PlanPreferences(avoid_instructors=["prof. adams"])
    assert ids(build_v2([C["INF351"]], avoid))[0] == "INF351-02N"
    prefer = PlanPreferences(prefer_instructors=["T. Davis"], minimize_gaps=False)
    assert "INF351-02P" in ids(build_v2([C["INF351"]], prefer))


def test_missed_preferred_instructor_costs_one_only_when_it_was_possible():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20"), instructor="X"))
    t = build_v2([c], PlanPreferences(prefer_instructors=["Y"])).timetables[0]
    assert t.penalty == 0


# ---------- seats ----------

def test_full_sections_are_dropped_unless_pinned_and_kept_flagged_when_all_are_full():
    lec = sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20"), children=["AAA-01P", "AAA-02P"])
    full_p = sec("AAA-01P", "practice", 0, ("wed", "10:30", "11:20"))
    open_p = sec("AAA-02P", "practice", 5, ("thu", "10:30", "11:20"))
    c = course("AAA", lec, full_p, open_p)
    assert ids(build_v2([c], PlanPreferences())) == ["AAA-01N", "AAA-02P"]
    assert ids(build_v2([c], PlanPreferences(), pins={"AAA-01P"})) == ["AAA-01N", "AAA-01P"]
    only_full = course("AAA", lec, full_p)
    t = build_v2([only_full], PlanPreferences()).timetables[0]
    assert t.section_ids == ["AAA-01N", "AAA-01P"] and t.full_sections == ["AAA-01P"]


def test_a_section_exactly_at_capacity_is_full_and_one_seat_left_is_low():
    lec = sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20"), children=["AAA-01P", "AAA-02P"])
    exactly_full = sec("AAA-01P", "practice", 0, ("wed", "10:30", "11:20"))
    assert exactly_full.capacity == exactly_full.enrolled
    last_seat = sec("AAA-02P", "practice", 1, ("thu", "10:30", "11:20"))
    t = build_v2([course("AAA", lec, exactly_full, last_seat)], PlanPreferences()).timetables[0]
    assert t.section_ids == ["AAA-01N", "AAA-02P"]
    assert [(p.signal, p.count) for p in t.breakdown] == [("low_seats", 1)]


# ---------- search, alternatives, repair ----------

def test_back_to_back_classes_do_not_overlap():
    a = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20")))
    b = course("BBB", sec("BBB-01N", "lecture", 9, ("mon", "11:20", "12:10")))
    out = build_v2([a, b], PlanPreferences())
    assert out.unplaced == [] and ids(out) == ["AAA-01N", "BBB-01N"]


def test_empty_candidate_set_gives_no_timetable_and_nothing_unplaced():
    out = build_v2([], PlanPreferences())
    assert (out.timetables, out.unplaced, out.search_complete) == ([], [], True)


def test_alternatives_are_diverse_labelled_and_conflict_free():
    out = build_v2([C["INF351"], C["MAT351"], C["INF361"]], PlanPreferences(), mode="alternatives", limit=3)
    assert [t.id for t in out.timetables] == ["A", "B", "C"]
    index = sections_of("INF351", "MAT351", "INF361")
    for i, t in enumerate(out.timetables):
        assert 1 <= len(t.labels) <= 2
        assert find_conflicts([index[s] for s in t.section_ids]) == []
        for other in out.timetables[:i]:
            a, b = set(t.section_ids), set(other.section_ids)
            assert max(len(a - b), len(b - a)) >= 2 or t.metrics.days != other.metrics.days
    penalties = [t.penalty for t in out.timetables]
    assert penalties == sorted(penalties)


def test_build_is_deterministic():
    args = ([C["INF351"], C["MAT351"], C["INF361"]], PlanPreferences())
    assert build_v2(*args, mode="alternatives").model_dump() == build_v2(*args, mode="alternatives").model_dump()


def test_repair_changes_as_little_as_possible():
    base = build_v2([C["INF351"], C["MAT351"]], PlanPreferences(minimize_gaps=False))
    current = ids(base)
    # Adding a course whose practice prefers Wednesday must not reshuffle the others for a small gain.
    extra = course("CCC", sec("CCC-01N", "lecture", 9, ("fri", "13:30", "14:20")))
    out = build_v2([C["INF351"], C["MAT351"], extra], PlanPreferences(), current=current, mode="repair")
    assert set(current) <= set(ids(out))
    assert not any(p.signal == "changed_section" for p in out.timetables[0].breakdown)


def test_repair_counts_five_per_changed_section_and_keeps_the_lecture_when_it_can():
    current = ["INF351-01N", "INF351-01P"]
    out = build_v2([C["INF351"]], PlanPreferences(free_days=[FreeDayPref(day="wed", hard=True)]),
                   current=current, mode="repair")
    assert ids(out) == ["INF351-01N", "INF351-02P"]
    item = next(p for p in out.timetables[0].breakdown if p.signal == "changed_section")
    assert (item.weight, item.count) == (5, 1)


def test_registered_sections_are_fixed_others_avoid_them_and_seats_do_not_matter():
    registered = {"INF271": [sec("INF271-01N", "lecture", 0, ("mon", "10:30", "12:20"))]}
    out = build_v2([C["INF351"]], PlanPreferences(), registered=registered)
    t = out.timetables[0]
    assert t.section_ids == ["INF351-02N", "INF351-03P"]  # Monday 10:30 is taken
    assert any(m.section_id == "INF271-01N" for m in t.meetings)
    assert not any(p.signal == "low_seats" for p in t.breakdown)


def test_node_cap_sets_search_incomplete():
    out = build_v2([C["INF351"], C["MAT351"], C["INF361"]], PlanPreferences(), node_cap=2)
    assert out.search_complete is False


# ---------- infeasible: diagnostics (§6.3 step 8) ----------

def test_friday_trap_names_the_filter_and_offers_the_soft_friday_with_its_cost():
    trap = course("TRP",
                  sec("TRP-01N", "lecture", 9, ("mon", "15:30", "16:20"), children=["TRP-01P", "TRP-02P"]),
                  sec("TRP-01P", "practice", 9, ("fri", "08:30", "09:20")),
                  sec("TRP-02P", "practice", 9, ("fri", "13:30", "14:20")))
    prefs = PlanPreferences(free_days=[FreeDayPref(day="fri", hard=True)])
    out = build_v2([C["MAT351"], trap], prefs)
    assert ids(out) == ["MAT351-01N", "MAT351-01P"]  # the rest is still built
    assert [(u.code, u.reason, u.filters) for u in out.unplaced] == [("TRP", "filtered", ["free_day:fri"])]
    relax = out.diagnostics.relaxations
    assert [(r.kind, r.ref, r.cost) for r in relax] == [("free_day", "fri", 1)]


def test_incompatible_pair_is_reported_and_dropping_either_one_is_offered():
    a = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "12:20")))
    b = course("BBB", sec("BBB-01N", "lecture", 9, ("mon", "11:30", "12:20")))
    out = build_v2([a, b, C["MAT351"]], PlanPreferences(), slots={"BBB": "INF3XX"})
    assert len(out.timetables) == 1 and "MAT351-01N" in ids(out)
    assert [u.code for u in out.unplaced] == ["AAA"] or [u.code for u in out.unplaced] == ["BBB"]
    assert out.unplaced[0].reason == "conflict"
    assert out.diagnostics.incompatible_pairs == [("AAA", "BBB")]
    assert {(d.code, d.slot) for d in out.diagnostics.drops} == {("AAA", None), ("BBB", "INF3XX")}


def test_course_without_sections_is_unplaced_and_the_rest_builds():
    out = build_v2([C["MAT351"], course("EMPTY")], PlanPreferences())
    assert [(u.code, u.reason) for u in out.unplaced] == [("EMPTY", "no_sections")]
    assert ids(out) == ["MAT351-01N", "MAT351-01P"]
    assert out.diagnostics is None


def test_pin_that_blocks_everything_is_offered_as_a_relaxation():
    a = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20")),
               sec("AAA-02N", "lecture", 9, ("tue", "10:30", "11:20")), links=False)
    b = course("BBB", sec("BBB-01N", "lecture", 9, ("mon", "10:30", "11:20")))
    out = build_v2([a, b], PlanPreferences(), pins={"AAA-01N"})
    assert [(r.kind, r.ref) for r in out.diagnostics.relaxations] == [("pin", "AAA-01N")]


# ---------- backups and repair proposals ----------

def test_backups_for_a_practice_come_from_the_same_lecture_and_skip_full_or_clashing_ones():
    current = ["INF351-01N", "INF351-01P", "MAT351-01N", "MAT351-01P"]
    spare = backups(current, [C["INF351"], C["MAT351"]], PlanPreferences())
    assert [b.section_ids for b in spare["INF351-01P"]] == [["INF351-02P"]]  # 03P belongs to 02N
    lecture = spare["INF351-01N"]
    assert [(b.section_ids, b.replaces) for b in lecture] == [(["INF351-02N", "INF351-03P"], ["INF351-01N", "INF351-01P"])]
    assert spare["MAT351-01P"] == []


def test_backups_are_sorted_by_seats_and_respect_hard_preferences():
    current = ["INF361-01N", "INF361-01P"]
    spare = backups(current, [C["INF361"]], PlanPreferences())
    assert [b.section_ids for b in spare["INF361-01P"]] == [["INF361-02P"]]
    no_thu = PlanPreferences(free_days=[FreeDayPref(day="thu", hard=True)])
    assert backups(current, [C["INF361"]], no_thu)["INF361-01P"] == []


def test_repair_proposal_replaces_a_full_section_and_is_only_a_proposal():
    current = ["INF361-01N", "INF361-01P"]
    filled = C["INF361"].model_copy(deep=True)
    filled.sections[1].seats_left = 0
    proposal = propose_repair(current, [filled], PlanPreferences())
    assert proposal.reasons == {"INF361-01P": "full"}
    assert proposal.replaced == {"INF361-01P": ["INF361-02P"]}
    assert proposal.section_ids == ["INF361-01N", "INF361-02P"]
    assert proposal.base_section_ids == current
    assert current == ["INF361-01N", "INF361-01P"]  # nothing applied


def test_repair_proposal_handles_a_vanished_section_and_ignores_registered_ones():
    current = ["INF351-01N", "INF351-01P"]
    gone = C["INF351"].model_copy(deep=True)
    gone.sections = [s for s in gone.sections if s.id != "INF351-01P"]
    gone.sections[0].children = ["INF351-02P"]
    registered = {"INF271": [sec("INF271-01N", "lecture", 0, ("thu", "08:30", "10:20"))]}
    proposal = propose_repair(current + ["INF271-01N"], [gone], PlanPreferences(), registered=registered,
                              previous=C["INF351"].sections)
    assert proposal.reasons == {"INF351-01P": "gone"}
    assert proposal.replaced == {"INF351-01P": ["INF351-02P"]}


def test_no_repair_needed_gives_none():
    assert propose_repair(["MAT351-01N", "MAT351-01P"], [C["MAT351"]], PlanPreferences()) is None


def test_ties_never_earn_a_comparative_label():
    c = course("AAA", sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20")),
               sec("AAA-02N", "lecture", 9, ("mon", "10:30", "11:20")),
               sec("AAA-01P", "practice", 9, ("tue", "10:30", "11:20")),
               sec("AAA-02P", "practice", 9, ("tue", "10:30", "11:20")), links=False)
    out = build_v2([c], PlanPreferences(), mode="alternatives")
    assert len(out.timetables) == 2
    assert [t.labels for t in out.timetables] == [["alternative"], ["alternative"]]


def test_diagnostics_report_an_incomplete_search():
    trap = course("TRP",
                  sec("TRP-01N", "lecture", 9, ("mon", "15:30", "16:20"), children=["TRP-01P"]),
                  sec("TRP-01P", "practice", 9, ("fri", "08:30", "09:20")))
    prefs = PlanPreferences(free_days=[FreeDayPref(day="fri", hard=True)])
    out = build_v2([C["MAT351"], trap], prefs, node_cap=2)
    assert out.search_complete is True
    assert out.diagnostics.search_complete is False


def test_partial_repair_holds_the_unfixable_course_and_a_second_pass_does_not_cycle():
    inf361 = C["INF361"].model_copy(deep=True)
    inf361.sections[1].seats_left = 0  # 01P full, 02P open: fixable
    mat = C["MAT351"].model_copy(deep=True)
    mat.sections[1].seats_left = 0  # its only practice: not fixable
    current = ["INF361-01N", "INF361-01P", "MAT351-01N", "MAT351-01P"]
    proposal = propose_repair(current, [inf361, mat], PlanPreferences())
    assert proposal.section_ids == ["INF361-01N", "INF361-02P", "MAT351-01N", "MAT351-01P"]
    assert proposal.unresolved == ["MAT351"] and proposal.replaced == {"INF361-01P": ["INF361-02P"]}
    assert proposal.reasons == {"INF361-01P": "full", "MAT351-01P": "full"}
    assert propose_repair(proposal.section_ids, [inf361, mat], PlanPreferences()) is None


def test_vanished_sections_are_matched_by_their_id_prefix_before_guessing():
    xxx = course("XXX", sec("XXX-01N", "lecture", 5, ("mon", "08:30", "09:20"), children=["XXX-01P"]),
                 sec("XXX-01P", "practice", 5, ("tue", "08:30", "09:20")),
                 sec("XXX-02N", "lecture", 5, ("mon", "13:30", "14:20"), children=["XXX-02P"]),
                 sec("XXX-02P", "practice", 5, ("tue", "13:30", "14:20")))
    yyy = course("YYY", sec("YYY-01N", "lecture", 5, ("wed", "08:30", "09:20"), children=["YYY-01P", "YYY-02P"]),
                 sec("YYY-01P", "practice", 5, ("thu", "08:30", "09:20")),
                 sec("YYY-02P", "practice", 5, ("thu", "13:30", "14:20")))
    current = ["XXX-01N", "XXX-01P", "YYY-01N", "YYY-01P"]
    x2 = xxx.model_copy(deep=True)
    x2.sections = x2.sections[2:]  # XXX's whole first bundle is gone
    y2 = yyy.model_copy(deep=True)
    y2.sections = [s for s in y2.sections if s.id != "YYY-01P"]
    y2.sections[0].children = ["YYY-02P"]
    proposal = propose_repair(current, [x2, y2], PlanPreferences())
    assert proposal.replaced == {"XXX-01N": ["XXX-02N", "XXX-02P"], "XXX-01P": ["XXX-02P"], "YYY-01P": ["YYY-02P"]}
    assert proposal.kinds == {"XXX-01N": "lecture", "XXX-01P": "practice", "YYY-01P": "practice"}
