"""The branch-and-bound search: it must return what exhaustive search returns, in few nodes, and say honestly when it stops."""

import random
from itertools import product

import pytest

from bytan.domain.conflicts import find_conflicts
from bytan.domain.timetable import HardFilters, bundles, build_v2, measure
from bytan.schemas import Course, FreeDayPref, PlanPreferences, Section, Slot, TimePref

DAYS = ["mon", "tue", "wed", "thu", "fri"]
HOURS = [f"{8 + k:02d}:30" for k in range(10)]  # period starts 08:30 ... 17:30


def hhmm(start: str, periods: int) -> str:
    h, m = map(int, start.split(":"))
    total = h * 60 + m + 60 * (periods - 1) + 50
    return f"{total // 60:02d}:{total % 60:02d}"


def random_course(rng: random.Random, code: str, lectures: int, practices: int) -> Course:
    sections = []
    for kind, n, length in (("lecture", lectures, 2), ("practice", practices, 1)):
        for i in range(n):
            start = rng.choice(HOURS[: 10 - length + 1])
            sections.append(Section(
                id=f"{code}-{i + 1:02d}{'N' if kind == 'lecture' else 'P'}", course_code=code, kind=kind,
                number=f"{i + 1:02d}", instructor=rng.choice(["Adams", "Baker", "Clark", "Davis"]),
                capacity=30, enrolled=30 - 5, seats_left=rng.choice([1, 2, 5, 9, 14]),
                slots=[Slot(weekday=rng.choice(DAYS), start=start, end=hhmm(start, length), room="R")]))
    return Course(code=code, title=code, credits=5, kind="mandatory", department="X", sections=sections, links_known=False)


def instance(seed: int, courses: int, lectures: int, practices: int) -> list[Course]:
    rng = random.Random(seed)
    return [random_course(rng, f"C{i}", lectures, practices) for i in range(courses)]


def exhaustive_best(courses, prefs, fixed=(), cur=None):
    """The old way: every complete conflict-free timetable, scored; the minimum penalty."""
    filters = HardFilters(prefs, set(), set())
    choices = {c.code: [b for b in bundles(c) if not filters.violations(c, b)] for c in courses}
    best = None
    for combo in product(*choices.values()):
        chosen = [s for b in combo for s in b]
        if find_conflicts(chosen + list(fixed)):
            continue
        penalty = measure(chosen, list(fixed), prefs, choices, cur)[0]
        best = penalty if best is None else min(best, penalty)
    return best


PREFS = [
    PlanPreferences(),
    PlanPreferences(minimize_gaps=False),
    PlanPreferences(free_days=[FreeDayPref(day="fri", hard=False), FreeDayPref(day="mon", hard=False)]),
    PlanPreferences(earliest_start=TimePref(time="10:30"), latest_end=TimePref(time="15:30")),
    PlanPreferences(prefer_instructors=["Baker"]),
    PlanPreferences(free_days=[FreeDayPref(day="wed", hard=True)], earliest_start=TimePref(time="09:30", hard=True)),
]


@pytest.mark.parametrize("seed", range(24))
def test_search_matches_exhaustive_search_on_small_instances(seed):
    courses = instance(seed, courses=3 + seed % 2, lectures=2, practices=2)
    prefs = PREFS[seed % len(PREFS)]
    expected = exhaustive_best(courses, prefs)
    outcome = build_v2(courses, prefs, limit=1, diagnose=False)
    assert outcome.search_complete
    if expected is None or outcome.unplaced:
        return  # nothing complete exists, or the hard filters cut a course: covered by the partial-result tests
    assert outcome.timetables[0].penalty == expected
    assert find_conflicts([s for c in courses for s in c.sections if s.id in outcome.timetables[0].section_ids]) == []


@pytest.mark.parametrize("seed", range(8))
def test_search_matches_exhaustive_search_around_a_registered_section_and_in_repair(seed):
    courses = instance(100 + seed, courses=3, lectures=2, practices=2)
    registered = instance(200 + seed, courses=1, lectures=1, practices=1)[0]
    registered.code = "REG"
    held = [s.model_copy(update={"id": s.id.replace("C0", "REG"), "course_code": "REG"}) for s in registered.sections[:1]]
    prefs = PREFS[seed % len(PREFS)]
    first = build_v2(courses, prefs, registered={"REG": held}, limit=1, diagnose=False)
    if not first.timetables or first.unplaced:
        return
    cur = first.timetables[0].section_ids
    owner = {s.id: c.code for c in courses for s in c.sections}
    again = build_v2(courses, prefs, registered={"REG": held}, current=cur, mode="repair", limit=1, diagnose=False)
    expected = exhaustive_best(courses, prefs, fixed=held, cur={i: owner[i] for i in cur})
    assert again.timetables[0].penalty == expected


def test_alternatives_are_the_greedy_diverse_picks_of_the_exhaustive_order():
    courses = instance(7, courses=3, lectures=3, practices=2)
    prefs = PlanPreferences()
    choices = {c.code: bundles(c) for c in courses}
    scored = []
    for combo in product(*choices.values()):
        chosen = [s for b in combo for s in b]
        if not find_conflicts(chosen):
            score = measure(chosen, [], prefs, choices, None)
            scored.append((score[0], sorted(s.id for s in chosen), score[2].days))
    scored.sort(key=lambda r: (r[0], r[1]))
    picked = []
    for pen, ids, days in scored:
        if all(max(len(set(ids) - set(p[1])), len(set(p[1]) - set(ids))) >= 2 or days != p[2] for p in picked):
            picked.append((pen, ids, days))
        if len(picked) == 3:
            break
    outcome = build_v2(courses, prefs, mode="alternatives", limit=3, diagnose=False)
    assert [t.penalty for t in outcome.timetables] == [p[0] for p in picked]


# ---------- the benchmark: node counts, not wall time ----------

@pytest.mark.parametrize("seed", [1, 2, 3, 4, 5])
def test_seven_courses_with_nine_bundles_each_build_completely_in_few_nodes(seed):
    courses = instance(seed, courses=7, lectures=3, practices=3)
    assert sum(len(bundles(c)) for c in courses) >= 7 * 7  # nine picks per course, a few of them clash with themselves
    stats: dict = {}
    outcome = build_v2(courses, PlanPreferences(), limit=1, diagnose=False, stats=stats)
    assert outcome.search_complete and outcome.timetables and not outcome.unplaced
    assert stats["nodes"] < 20_000, stats  # the old search hit its 20 000 cap here without finishing


@pytest.mark.parametrize("prefs", PREFS[:5])
def test_the_penalty_bound_cuts_most_of_the_tree(prefs):
    courses = instance(11, courses=6, lectures=3, practices=3)
    stats: dict = {}
    outcome = build_v2(courses, prefs, limit=1, diagnose=False, stats=stats)
    assert outcome.search_complete and stats["nodes"] < 20_000, stats


def test_the_search_is_deterministic():
    courses = instance(21, courses=6, lectures=3, practices=3)
    runs = [build_v2(courses, PlanPreferences(), mode="alternatives", limit=3, diagnose=False) for _ in range(3)]
    assert all([t.section_ids for t in r.timetables] == [t.section_ids for t in runs[0].timetables] for r in runs)


def test_a_capped_search_is_reported_not_complete():
    courses = instance(3, courses=7, lectures=3, practices=3)
    outcome = build_v2(courses, PlanPreferences(), limit=1, diagnose=False, node_cap=40)
    assert outcome.search_complete is False
