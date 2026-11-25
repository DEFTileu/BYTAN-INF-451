from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha1
from itertools import pairwise, product
from string import ascii_uppercase
from typing import Literal

from bytan.domain.conflicts import find_conflicts
from bytan.domain.periods import EARLY_CUTOFF, period_span, to_minutes
from bytan.schemas import (
    Backup,
    BuildOutcome,
    BuildResult,
    Course,
    Diagnostics,
    Drop,
    FreeDayPref,
    Meeting,
    PenaltyItem,
    PlanPreferences,
    Preferences,
    Relaxation,
    RepairProposal,
    Section,
    TimePref,
    Timetable,
    TimetableMetrics,
    Unplaced,
    Variant,
    VariantMetrics,
)

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"]
NODE_CAP = 60_000  # default search limit, read at call time; the plan service sets it from BYTAN_PLANNER_NODE_CAP. 7 courses x 9 bundles take about 10 000


def _options(course: Course) -> list[tuple[Section, ...]]:
    """Conflict-free picks of one section per kind; open sections only unless a kind has none open."""
    per_kind = []
    for kind in dict.fromkeys(s.kind for s in course.sections):
        same = [s for s in course.sections if s.kind == kind]
        per_kind.append([s for s in same if s.seats_left > 0] or same)
    if not per_kind:
        return []
    return [combo for combo in product(*per_kind) if not find_conflicts(list(combo))]


def meetings_of(sections: list[Section]) -> list[Meeting]:
    rows = [Meeting(section_id=s.id, course_code=s.course_code, kind=s.kind, weekday=sl.weekday,
                    start=sl.start, end=sl.end, room=sl.room)
            for s in sections for sl in s.slots]
    return sorted(rows, key=lambda m: (DAYS.index(m.weekday), to_minutes(m.start)))


def _measure(sections: list[Section], prefs: Preferences) -> tuple[int, VariantMetrics]:
    meetings = meetings_of(sections)
    earliest = to_minutes(prefs.earliest_start or EARLY_CUTOFF)
    free = set(prefs.free_days)
    by_day: dict[str, list[Meeting]] = {}
    for m in meetings:
        by_day.setdefault(m.weekday, []).append(m)

    gaps = 0
    for day_meetings in by_day.values():
        for a, b in zip(day_meetings, day_meetings[1:]):
            a_first, a_count = period_span(a.start, a.end)
            b_first, _ = period_span(b.start, b.end)
            gaps += max(0, b_first - (a_first + a_count))

    early_pref = sum(1 for ms in by_day.values() if min(to_minutes(m.start) for m in ms) < earliest)
    early = sum(1 for ms in by_day.values() if min(to_minutes(m.start) for m in ms) < to_minutes(EARLY_CUTOFF))
    free_classes = sum(1 for m in meetings if m.weekday in free)
    tightest = min(sections, key=lambda s: s.seats_left)
    score = 3 * early_pref + 2 * free_classes + gaps + (2 if tightest.seats_left <= 2 else 0)
    return score, VariantMetrics(early_days=early, free_day_classes=free_classes, gaps=gaps,
                                 tightest_section=tightest.id, tightest_seats=tightest.seats_left)


def build_variants(courses: list[Course], prefs: Preferences, limit: int = 3) -> BuildResult:
    unique = list({c.code: c for c in courses}.values())
    options = {c.code: _options(c) for c in unique}
    unplaced = [c.code for c in unique if not options[c.code]]
    # Most constrained first: fewest options, so dead ends surface early.
    order = sorted((c for c in unique if options[c.code]), key=lambda c: len(options[c.code]))
    if not order:
        return BuildResult(variants=[], unplaced=unplaced)

    leaves: list[list[Section]] = []
    nodes = 0

    def walk(i: int, chosen: list[Section]) -> None:
        nonlocal nodes
        nodes += 1
        if nodes > NODE_CAP:
            return
        if i == len(order):
            leaves.append(chosen)
            return
        for combo in options[order[i].code]:
            picked = chosen + list(combo)
            if not find_conflicts(picked):
                walk(i + 1, picked)

    walk(0, [])
    scored = [(*_measure(sections, prefs), sections) for sections in leaves]
    scored.sort(key=lambda r: (r[0], sorted(s.id for s in r[2])))
    variants = []
    for i, (_, metrics, sections) in enumerate(scored[:limit]):
        variants.append(Variant(id=ascii_uppercase[i], section_ids=sorted(s.id for s in sections),
                                meetings=meetings_of(sections), metrics=metrics))
    return BuildResult(variants=variants, unplaced=unplaced)


# ---------- v2 (docs/plans/semester-planner-agent.md §6.3) ----------
# build_variants above stays for the v1 routes and tools until the planner replaces them.

Bundle = tuple[Section, ...]

WEIGHTS = {  # proposal from the spec; the Product Owner approves weights (ADR-0004, §13 Q12)
    "soft_free_day": 4, "soft_early_start": 3, "soft_late_end": 2, "gap": 1,
    "missed_instructor": 1, "low_seats": 2, "changed_section": 5,
    "early_bias": 1, "late_bias": 1,  # a day window's bias: at most BIAS_CAP for the whole timetable, so above one gap period and below an early start (3)
}
LOW_SEATS = 2
BIAS_CAP = 2
LAST_PERIOD = 10  # P11, the latest period; the late bias counts back from it
MAX_RELAX_RUNS = 6
ID_SUFFIX_KIND = {"N": "lecture", "P": "practice", "L": "lab"}  # SDU section ids end in 01N / 02P / 03L


def _norm(name: str) -> str:
    return " ".join(name.split()).casefold()


def intervals(sections) -> list[tuple[str, int, int]]:
    return [(sl.weekday, to_minutes(sl.start), to_minutes(sl.end)) for s in sections for sl in s.slots]


def clash(a: list[tuple[str, int, int]], b: list[tuple[str, int, int]]) -> bool:
    return any(d1 == d2 and max(s1, s2) < min(e1, e2) for d1, s1, e1 in a for d2, s2, e2 in b)


def bundles(course: Course) -> list[Bundle]:
    """Every pick the portal accepts: a lecture with a practice and a lab from its children (§4.3).

    Without link data any lecture x practice x lab is allowed, as in v1. Picks that clash with
    themselves are dropped.
    """
    by_kind = {k: [s for s in course.sections if s.kind == k] for k in ("lecture", "practice", "lab")}
    if course.links_known:
        combos = []
        for lec in by_kind["lecture"]:
            parts = [[lec]]
            for kind in ("practice", "lab"):
                if by_kind[kind]:
                    parts.append([s for s in by_kind[kind] if s.id in lec.children])
            combos += list(product(*parts))
    else:
        kinds = [v for v in by_kind.values() if v]
        combos = list(product(*kinds)) if kinds else []
    return [c for c in combos if not find_conflicts(list(c))]


def soft_limits(prefs: PlanPreferences):
    """day -> (earliest start, latest end) in minutes that cost points when broken; None means no such wish.

    Per bound: a day's own window bound if it has one (it counts here when the window is soft), else the
    plan-wide wish. A hard wish never appears here: it filtered the sections already.
    """
    def minutes(pref):
        return to_minutes(pref.time) if pref and not pref.hard else None

    default = (minutes(prefs.earliest_start), minutes(prefs.latest_end))
    def bound(w, own, plan_wide):
        return plan_wide if own is None else None if w.hard else to_minutes(own)

    own = {w.day: (bound(w, w.earliest_start, default[0]), bound(w, w.latest_end, default[1]))
           for w in prefs.day_windows}
    return lambda day: own.get(day, default)


class HardFilters:
    """Hard filters for one build. Each violation is named so diagnostics can say which one cut a course."""

    def __init__(self, prefs: PlanPreferences, pins: set[str], exclude: set[str]):
        self.pins, self.exclude = pins, exclude
        self.free = {f.day for f in prefs.free_days if f.hard}
        self.earliest = prefs.earliest_start.time if prefs.earliest_start and prefs.earliest_start.hard else None
        self.latest = prefs.latest_end.time if prefs.latest_end and prefs.latest_end.hard else None
        # A day's own window bound replaces the plan-wide one for that bound only.
        self.windows = {w.day: w for w in prefs.day_windows}
        self.avoid = {_norm(n) for n in prefs.avoid_instructors}

    def section_violations(self, s: Section) -> set[str]:
        found = set()
        if s.id in self.exclude:
            found.add("excluded")
        for sl in s.slots:
            if sl.weekday in self.free:
                found.add(f"free_day:{sl.weekday}")
            w = self.windows.get(sl.weekday)
            if w and w.earliest_start:
                if w.hard and to_minutes(sl.start) < to_minutes(w.earliest_start):
                    found.add(f"day_window:{sl.weekday}")
            elif self.earliest and to_minutes(sl.start) < to_minutes(self.earliest):
                found.add("earliest_start")
            if w and w.latest_end:
                if w.hard and to_minutes(sl.end) > to_minutes(w.latest_end):
                    found.add(f"day_window:{sl.weekday}")
            elif self.latest and to_minutes(sl.end) > to_minutes(self.latest):
                found.add("latest_end")
        if s.instructor and _norm(s.instructor) in self.avoid:
            found.add(f"avoid_instructor:{s.instructor}")
        return found

    def violations(self, course: Course, bundle: Bundle) -> set[str]:
        found = set().union(*(self.section_violations(s) for s in bundle))
        course_pins = {s.id for s in course.sections if s.id in self.pins}
        if course_pins - {s.id for s in bundle}:
            found.add(f"pin:{','.join(sorted(course_pins))}")
        return found


def _choices(course: Course, filters: HardFilters, fixed_iv: list) -> tuple[list[Bundle], list[str], bool]:
    """(bundles that pass, filters that alone cut every bundle, whether only full bundles are left).

    Removing one filter at a time is the same as asking which bundles fail on exactly that filter.
    """
    marked = [(b, filters.violations(course, b)) for b in bundles(course)]
    passing = [b for b, v in marked if not v]
    if not passing:
        names = sorted({n for _, v in marked for n in v})
        culprits = [n for n in names if n != "excluded" and any(v == {n} for _, v in marked)]
        return [], culprits or names, False
    passing = [b for b in passing if not clash(intervals(b), fixed_iv)]
    open_ = [b for b in passing if all(s.seats_left > 0 or s.id in filters.pins for s in b)]
    return (open_, [], False) if open_ else (passing, [], True)


def _day_score(sections, day: str, bias: str) -> int | None:
    """How far into the day (early) or how far from its end (late) a pick's classes on `day` sit; None if none are on it."""
    firsts = [period_span(sl.start, sl.end)[0] for s in sections for sl in s.slots if sl.weekday == day]
    if not firsts:
        return None
    return sum(firsts) if bias == "early" else sum(LAST_PERIOD - f for f in firsts)


def _lateness(chosen: list[Section], choices: dict[str, list[Bundle]], day: str, bias: str) -> int:
    """Periods by which the chosen classes on `day` sit worse than each course's best way of being on that day.

    Counted against the course's own other picks, so a busy day does not drown the difference between two
    practices (a plain sum of start periods would). A course that is not on `day` adds nothing.
    """
    total = 0
    for code, options in choices.items():
        mine = _day_score([s for s in chosen if s.course_code == code], day, bias)
        if mine is None:
            continue
        best = min((x for x in (_day_score(b, day, bias) for b in options) if x is not None), default=mine)
        total += mine - min(best, mine)
    return total


def measure(chosen: list[Section], fixed: list[Section], prefs: PlanPreferences, choices: dict[str, list[Bundle]],
            current: dict[str, str | None] | None) -> tuple[int, list[PenaltyItem], TimetableMetrics]:
    """Penalty, its named breakdown, and metrics. `current` (section id -> course) turns on the repair penalty."""
    meetings = meetings_of(chosen + fixed)
    by_day: dict[str, list[Meeting]] = {}
    for m in meetings:
        by_day.setdefault(m.weekday, []).append(m)
    counts: dict[str, int] = {}

    def add(signal: str, n: int = 1) -> None:
        if n:
            counts[signal] = counts.get(signal, 0) + n

    soft_free = {f.day for f in prefs.free_days if not f.hard}
    add("soft_free_day", sum(1 for d in soft_free if d in by_day))
    limits = soft_limits(prefs)
    for day, ms in by_day.items():
        early, late = limits(day)
        if early is not None and min(to_minutes(m.start) for m in ms) < early:
            add("soft_early_start")
        if late is not None and max(to_minutes(m.end) for m in ms) > late:
            add("soft_late_end")
    bias: dict[str, int] = {}
    for w in {w.day: w for w in prefs.day_windows}.values():
        if w.bias:
            bias[f"{w.bias}_bias"] = bias.get(f"{w.bias}_bias", 0) + _lateness(chosen, choices, w.day, w.bias)
    room = BIAS_CAP  # the cap is for the whole timetable, so the bias can never outweigh a free day or an early start
    for signal in sorted(bias):
        add(signal, min(bias[signal], room))
        room -= min(bias[signal], room)
    gaps = 0
    for ms in by_day.values():
        for a, b in pairwise(ms):
            a_first, a_count = period_span(a.start, a.end)
            b_first, _ = period_span(b.start, b.end)
            gaps += max(0, b_first - (a_first + a_count))
    if prefs.minimize_gaps:
        add("gap", gaps)
    preferred = {_norm(n) for n in prefs.prefer_instructors}
    if preferred:
        chosen_ids = {s.id for s in chosen}
        for options in choices.values():
            if any(_norm(s.instructor) in preferred for b in options for s in b):
                picked = next((b for b in options if all(s.id in chosen_ids for s in b)), None)
                if picked and not any(_norm(s.instructor) in preferred for s in picked):
                    add("missed_instructor")
    add("low_seats", sum(1 for s in chosen if s.seats_left <= LOW_SEATS))
    if current is not None:
        placed = {s.course_code for s in chosen}
        chosen_ids = {s.id for s in chosen}
        add("changed_section", sum(1 for sid, code in current.items() if code in placed and sid not in chosen_ids))

    breakdown = [PenaltyItem(signal=k, weight=WEIGHTS[k], count=v) for k, v in counts.items()]
    metrics = TimetableMetrics(
        gaps=gaps, days=[d for d in DAYS if d in by_day],
        earliest_start=min((m.start for m in meetings), key=to_minutes, default=None),
        latest_end=max((m.end for m in meetings), key=to_minutes, default=None),
        min_seats=min((s.seats_left for s in chosen), default=None),
    )
    return sum(WEIGHTS[k] * v for k, v in counts.items()), breakdown, metrics


def _differs(a: set[str], b: set[str], days_a: list[str], days_b: list[str]) -> bool:
    return max(len(a - b), len(b - a)) >= 2 or days_a != days_b


def _label(timetables: list[Timetable]) -> None:
    """1-2 labels each, in comparison with the others."""
    if not timetables:
        return
    if len(timetables) == 1:
        timetables[0].labels = ["best_match"]
        return
    keys = {
        "fewest_gaps": lambda t: t.metrics.gaps,
        "starts_latest": lambda t: -to_minutes(t.metrics.earliest_start or "00:00"),
        "most_seats": lambda t: -(t.metrics.min_seats or 0),
        "fewest_days": lambda t: len(t.metrics.days),
    }
    for t in timetables:
        others = [o for o in timetables if o is not t]
        won = [name for name, key in keys.items() if all(key(t) < key(o) for o in others)]
        free = [f"free_day:{d}" for d in DAYS[:5]
                if d not in t.metrics.days and all(d in o.metrics.days for o in others)]
        t.labels = (free + won)[:2]
    for t in timetables:
        if not t.labels:
            others = [o for o in timetables if o is not t]
            t.labels = ["best_match"] if all(t.penalty < o.penalty for o in others) else ["alternative"]


def _timetable(tid: str, chosen: list[Section], fixed: list[Section], score: tuple, full: set[str]) -> Timetable:
    penalty, breakdown, metrics = score
    return Timetable(id=tid, section_ids=sorted(s.id for s in chosen), meetings=meetings_of(chosen + fixed),
                     penalty=penalty, breakdown=breakdown, metrics=metrics,
                     full_sections=sorted(s.id for s in chosen if s.id in full))


# ---------- the search (branch and bound on the penalty, spec §6.3 step 3) ----------

WEEK = {d: i for i, d in enumerate(DAYS)}


@dataclass
class _Info:
    """What the search needs to know about one bundle, computed once."""

    bundle: Bundle
    ids: tuple[str, ...]
    mask: int  # one bit per minute of the week: a clash is one AND
    days: tuple[tuple[str, int, int, int, int, int], ...]  # (day, first start, last end, first period, end period, periods)
    own: int  # the penalty this bundle carries alone: low seats, changed sections, a missed preferred instructor
    periods: int


@dataclass
class _Pick:
    key: tuple[int, int]  # (courses left out, penalty)
    ids: list[str]
    chosen: list[Section]
    score: tuple
    skips: frozenset[str]


def _info(bundle: Bundle, own: int) -> _Info:
    per_day: dict[str, list[int]] = {}
    mask = 0
    for s in bundle:
        for sl in s.slots:
            start, end = to_minutes(sl.start), to_minutes(sl.end)
            first, count = period_span(sl.start, sl.end)
            mask |= ((1 << (end - start)) - 1) << (WEEK[sl.weekday] * 1440 + start)
            d = per_day.setdefault(sl.weekday, [start, end, first, first + count, 0])
            d[0], d[1] = min(d[0], start), max(d[1], end)
            d[2], d[3] = min(d[2], first), max(d[3], first + count)
            d[4] += count
    days = tuple((day, *v) for day, v in sorted(per_day.items()))
    return _Info(bundle, tuple(s.id for s in bundle), mask, days, own, sum(v[4] for v in per_day.values()))


def _merge(agg: dict, days: tuple) -> dict:
    out = dict(agg)
    for day, start, end, first, last, count in days:
        if day in out:
            s0, e0, f0, l0, c0 = out[day]
            out[day] = (min(s0, start), max(e0, end), min(f0, first), max(l0, last), c0 + count)
        else:
            out[day] = (start, end, first, last, count)
    return out


def _search(order: list[str], choices: dict[str, list[Bundle]], fixed: list[Section], prefs: PlanPreferences,
            cur: dict[str, str | None] | None, node_cap: int, want: int) -> tuple[list[_Pick], bool, int]:
    """Up to `want` timetables, best first, each different enough from the earlier ones (`_differs`).

    Depth-first, fewest-choices course first, the cheapest child first. A node is cut when its lower bound
    cannot beat the best timetable found so far. The bound is the penalty that is already certain: what the
    chosen bundles carry alone, the cheapest each remaining course can still do, the soft-day, early-start and
    late-end penalties of the days used so far (adding classes never removes them), and the gaps so far less
    the periods the remaining courses could still put into them. Ties go to the first one found, which the
    fixed order makes deterministic. The bound leaves out the day-window bias, which only adds. The result is optimal unless `capped` (the node limit stopped the search).
    """
    soft_free = {f.day for f in prefs.free_days if not f.hard}
    limits = soft_limits(prefs)
    preferred = {_norm(n) for n in prefs.prefer_instructors}
    infos: dict[str, list[_Info]] = {}
    for code in order:
        liked = bool(preferred) and any(_norm(s.instructor) in preferred for b in choices[code] for s in b)
        rows = []
        for b in choices[code]:
            own = WEIGHTS["low_seats"] * sum(1 for s in b if s.seats_left <= LOW_SEATS)
            if liked and not any(_norm(s.instructor) in preferred for s in b):
                own += WEIGHTS["missed_instructor"]
            if cur is not None:
                ids = {s.id for s in b}
                own += WEIGHTS["changed_section"] * sum(1 for sid, c in cur.items() if c == code and sid not in ids)
            rows.append(_info(b, own))
        infos[code] = rows
    n = len(order)
    rest_own = [0] * (n + 1)
    rest_periods = [0] * (n + 1)
    for i in range(n - 1, -1, -1):
        rest_own[i] = rest_own[i + 1] + min(x.own for x in infos[order[i]])
        rest_periods[i] = rest_periods[i + 1] + max(x.periods for x in infos[order[i]])

    base: dict = {}
    base_mask = 0
    for s in fixed:
        base = _merge(base, _info((s,), 0).days)
        base_mask |= _info((s,), 0).mask

    def bound(agg: dict, own: int, i: int) -> int:
        total = own + rest_own[i]
        gaps = 0
        for day, (start, end, first, last, count) in agg.items():
            if day in soft_free:
                total += WEIGHTS["soft_free_day"]
            early, late = limits(day)
            if early is not None and start < early:
                total += WEIGHTS["soft_early_start"]
            if late is not None and end > late:
                total += WEIGHTS["soft_late_end"]
            gaps += last - first - count
        if prefs.minimize_gaps and gaps > rest_periods[i]:
            total += WEIGHTS["gap"] * (gaps - rest_periods[i])
        return total

    nodes = 0
    capped = False
    picks: list[_Pick] = []

    def solve(only_skips: frozenset[str] | None) -> _Pick | None:
        nonlocal nodes, capped
        best: _Pick | None = None

        def walk(i: int, picked: list, mask: int, agg: dict, own: int, skipped: int) -> None:
            nonlocal nodes, capped, best
            nodes += 1
            if nodes > node_cap:
                capped = True
                return
            if i == n:
                chosen = [s for x in picked if x for s in x.bundle]
                score = measure(chosen, fixed, prefs, choices, cur)
                key = (skipped, score[0])
                ids = sorted(s.id for s in chosen)
                if (best is None or key < best.key) and all(
                        _differs(set(ids), set(p.ids), score[2].days, p.score[2].days) for p in picks):
                    best = _Pick(key, ids, chosen, score,
                                 frozenset(order[j] for j, x in enumerate(picked) if x is None))
                return
            code = order[i]
            kids = []
            if only_skips is None or code not in only_skips:
                for idx, x in enumerate(infos[code]):
                    if not x.mask & mask:
                        agg2, own2 = _merge(agg, x.days), own + x.own
                        kids.append(((skipped, bound(agg2, own2, i + 1)), idx, x, agg2, own2))
            if only_skips is None or code in only_skips:
                kids.append(((skipped + 1, bound(agg, own, i + 1)), len(infos[code]), None, agg, own))
            kids.sort(key=lambda k: (k[0], k[1]))
            for key, _, x, agg2, own2 in kids:
                if best is not None and key >= best.key:
                    break  # sorted by bound: nothing after this one can beat the best either
                walk(i + 1, [*picked, x], mask | (x.mask if x else 0), agg2, own2, skipped + (x is None))

        walk(0, [], base_mask, base, 0, 0)
        return best

    only: frozenset[str] | None = None
    for _ in range(want):
        pick = solve(only)
        if pick is None:
            break
        picks.append(pick)
        only = pick.skips if only is None else only  # every option leaves out the same courses
    return picks, capped, nodes


def build_v2(
    courses: list[Course],
    prefs: PlanPreferences,
    *,
    registered: dict[str, list[Section]] | None = None,
    pins: set[str] | frozenset[str] = frozenset(),
    current: list[str] | None = None,
    mode: Literal["fresh", "repair", "alternatives"] = "fresh",
    limit: int = 3,
    node_cap: int | None = None,
    exclude: set[str] | frozenset[str] = frozenset(),
    slots: dict[str, str] | None = None,
    diagnose: bool = True,
    keep: set[str] | frozenset[str] = frozenset(),
    stats: dict | None = None,
) -> BuildOutcome:
    """Build a timetable for the plan's courses.

    registered sections are fixed: other courses never overlap them and seat rules ignore them.
    `keep` holds sections the build must not move the student off (an up-to-date checklist): they act as
    pins, but diagnostics never offer to relax them. mode=repair adds a penalty per changed section of
    `current`; mode=alternatives returns up to
    `limit` diverse options. A course that cannot be placed is reported in `unplaced` and the rest is
    still built. `slots` maps an elective's code to its slot, so diagnostics can offer another option.
    `stats`, when given, receives the number of search nodes visited ("nodes").
    """
    registered = registered or {}
    node_cap = NODE_CAP if node_cap is None else node_cap
    fixed = [s for secs in registered.values() for s in secs]
    fixed_iv = intervals(fixed)
    filters = HardFilters(prefs, set(pins) | set(keep), set(exclude))
    unique = [c for c in {c.code: c for c in courses}.values() if c.code not in registered]

    choices: dict[str, list[Bundle]] = {}
    full: set[str] = set()
    unplaced: list[Unplaced] = []
    for c in unique:
        if not bundles(c):
            unplaced.append(Unplaced(code=c.code, reason="no_sections"))
            continue
        fitting, culprits, only_full = _choices(c, filters, fixed_iv)
        if culprits:
            unplaced.append(Unplaced(code=c.code, reason="filtered", filters=culprits))
            continue
        if not fitting:
            hit = sorted(code for code, secs in registered.items()
                         if any(clash(intervals(b), intervals(secs)) for b in bundles(c)))
            unplaced.append(Unplaced(code=c.code, reason="conflict", conflicts_with=hit))
            continue
        if only_full:
            full |= {s.id for b in fitting for s in b if s.seats_left <= 0}
        choices[c.code] = fitting

    order = sorted(choices, key=lambda code: (len(choices[code]), code))
    ivs = {code: [intervals(b) for b in choices[code]] for code in order}

    owner = {s.id: c.code for c in courses for s in c.sections}
    cur = {sid: owner.get(sid) for sid in current} if mode == "repair" and current is not None else None
    found, capped, nodes = _search(order, choices, fixed, prefs, cur, node_cap, limit if mode == "alternatives" else 1)
    if stats is not None:
        stats["nodes"] = nodes
    if not order:  # nothing to place: only the registered sections, if any, make a timetable
        found = [_Pick((0, 0), [], [], measure([], fixed, prefs, choices, cur), frozenset())] if fixed else []
    skipped = set(found[0].skips) if found else set()
    if not found and order and capped:
        skipped = set(order)  # the search ran out before it found any timetable: say so, do not report an empty one

    picked_rows = [(p.key[1], p.ids, p.chosen, p.score, p.skips) for p in found]
    timetables = [_timetable(ascii_uppercase[i] if mode == "alternatives" else "current", r[2], fixed, r[3], full)
                  for i, r in enumerate(picked_rows)]
    if mode == "alternatives":
        _label(timetables)

    pairs = _incompatible_pairs(order, ivs) if skipped or (not picked_rows and order) else []
    for code in sorted(skipped):
        partners = sorted({b for a, b in pairs if a == code} | {a for a, b in pairs if b == code})
        unplaced.append(Unplaced(code=code, reason="search_limit" if capped else "conflict", conflicts_with=partners))

    outcome = BuildOutcome(timetables=timetables, unplaced=unplaced, search_complete=not capped)
    if diagnose and any(u.reason != "no_sections" for u in unplaced):
        outcome.diagnostics = _diagnose(courses, prefs, registered, set(pins), set(exclude), unplaced, pairs,
                                        slots or {}, node_cap, set(keep))
    return outcome


def _incompatible_pairs(order: list[str], ivs: dict[str, list]) -> list[tuple[str, str]]:
    pairs = []
    for i, a in enumerate(order):
        for b in order[i + 1:]:
            if all(clash(x, y) for x in ivs[a] for y in ivs[b]):
                pairs.append(tuple(sorted((a, b))))
    return sorted(pairs)


def _diagnose(courses, prefs: PlanPreferences, registered, pins: set[str], exclude: set[str],
              unplaced: list[Unplaced], pairs, slots: dict[str, str], node_cap: int,
              keep: set[str] = frozenset()) -> Diagnostics:
    stuck = {u.code for u in unplaced if u.reason != "no_sections"}
    with_sections = [c for c in courses if c.code not in {u.code for u in unplaced if u.reason == "no_sections"}]
    diag = Diagnostics(no_choice=[u for u in unplaced if u.reason in ("filtered", "no_sections")],
                       incompatible_pairs=pairs)

    def placed_all(outcome: BuildOutcome) -> bool:
        return not any(u.reason != "no_sections" for u in outcome.unplaced) and bool(outcome.timetables)

    def run(p: PlanPreferences, pin_set: set[str], course_list=with_sections) -> BuildOutcome:
        outcome = build_v2(course_list, p, registered=registered, pins=pin_set, exclude=exclude, limit=1,
                           node_cap=node_cap, diagnose=False, keep=keep)
        if not outcome.search_complete:
            diag.search_complete = False
        return outcome

    relaxed: list[tuple[str, str, PlanPreferences, set[str]]] = []
    for f in prefs.free_days:
        if f.hard:
            p = prefs.model_copy(deep=True)
            p.free_days = [x if x.day != f.day else FreeDayPref(day=x.day, hard=False) for x in p.free_days]
            relaxed.append(("free_day", f.day, p, pins))
    for key in ("earliest_start", "latest_end"):
        value = getattr(prefs, key)
        if value and value.hard:
            p = prefs.model_copy(deep=True)
            setattr(p, key, TimePref(time=value.time, hard=False))
            relaxed.append((key, value.time, p, pins))
    for w in prefs.day_windows:
        if w.hard:
            p = prefs.model_copy(deep=True)
            p.day_windows = [x if x.day != w.day else x.model_copy(update={"hard": False}) for x in p.day_windows]
            relaxed.append(("day_window", w.day, p, pins))
    for name in prefs.avoid_instructors:
        p = prefs.model_copy(deep=True)
        p.avoid_instructors = [n for n in p.avoid_instructors if n != name]
        relaxed.append(("avoid_instructor", name, p, pins))
    for pin in sorted(pins):
        relaxed.append(("pin", pin, prefs, pins - {pin}))

    own = {key: {w.day for w in prefs.day_windows if getattr(w, key)} for key in ("earliest_start", "latest_end")}

    for kind, ref, p, pin_set in relaxed[:MAX_RELAX_RUNS]:
        outcome = run(p, pin_set)
        if placed_all(outcome):
            best = outcome.timetables[0]
            if kind == "free_day":
                cost = sum(1 for m in best.meetings if m.weekday == ref)
            elif kind == "earliest_start":
                cost = sum(1 for d in best.metrics.days if d not in own[kind]  # a day's own bound replaces this one
                           and min(to_minutes(m.start) for m in best.meetings if m.weekday == d) < to_minutes(ref))
            elif kind == "latest_end":
                cost = sum(1 for d in best.metrics.days if d not in own[kind]
                           and max(to_minutes(m.end) for m in best.meetings if m.weekday == d) > to_minutes(ref))
            elif kind == "day_window":
                window = next(w for w in prefs.day_windows if w.day == ref)
                cost = sum(1 for m in best.meetings if m.weekday == ref and (
                    window.earliest_start and to_minutes(m.start) < to_minutes(window.earliest_start)
                    or window.latest_end and to_minutes(m.end) > to_minutes(window.latest_end)))
            elif kind == "pin":
                cost = 0 if ref in best.section_ids else 1
            else:
                index = {s.id: s for c in with_sections for s in c.sections}
                cost = sum(1 for i in best.section_ids if i in index and _norm(index[i].instructor) == _norm(ref))
            diag.relaxations.append(Relaxation(kind=kind, ref=ref, cost=cost, section_ids=best.section_ids))

    if not diag.relaxations:
        # Either side of a clash can go, so offer both: the student decides which one to keep.
        partners = {p for u in unplaced for p in u.conflicts_with if p not in registered}
        partners |= {x for pair in pairs for x in pair if stuck & set(pair)}
        for code in sorted(stuck | partners):
            if placed_all(run(prefs, pins, [c for c in with_sections if c.code != code])):
                diag.drops.append(Drop(code=code, slot=slots.get(code)))
    return diag


def backups(section_ids: list[str], courses: list[Course], prefs: PlanPreferences,
            registered: dict[str, list[Section]] | None = None, per_section: int = 2) -> dict[str, list[Backup]]:
    """1-2 replacements per timetable section: same course and kind, fits the rest, has seats (§6.3 step 10)."""
    registered = registered or {}
    index = {s.id: s for c in courses for s in c.sections}
    by_code = {c.code: c for c in courses}
    chosen = [index[i] for i in section_ids if i in index]
    fixed = [s for secs in registered.values() for s in secs]
    filters = HardFilters(prefs, set(), set())
    result: dict[str, list[Backup]] = {}
    for s in chosen:
        course = by_code[s.course_code]
        mine = [x for x in chosen if x.course_code == s.course_code]
        found: list[Backup] = []
        if s.kind == "lecture" and course.links_known:
            rest = intervals([x for x in chosen if x.course_code != s.course_code] + fixed)
            for b in bundles(course):
                if b[0].id == s.id or filters.violations(course, b) or any(x.seats_left <= 0 for x in b):
                    continue
                if not clash(intervals(b), rest):
                    ids = {x.id for x in b}
                    found.append(Backup(for_section=s.id, section_ids=sorted(ids),
                                        replaces=sorted(x.id for x in mine if x.id not in ids),
                                        seats_left=min(x.seats_left for x in b)))
        else:
            rest = intervals([x for x in chosen if x.id != s.id] + fixed)
            lecture = next((x for x in mine if x.kind == "lecture"), None)
            for cand in course.sections:
                if cand.kind != s.kind or cand.id == s.id or cand.seats_left <= 0:
                    continue
                if course.links_known and s.kind != "lecture" and lecture and cand.id not in lecture.children:
                    continue
                if filters.section_violations(cand) or clash(intervals([cand]), rest):
                    continue
                found.append(Backup(for_section=s.id, section_ids=[cand.id], replaces=[s.id], seats_left=cand.seats_left))
        found.sort(key=lambda b: (-b.seats_left, b.section_ids))
        result[s.id] = found[:per_section]
    return result


def propose_repair(current: list[str], courses: list[Course], prefs: PlanPreferences, *,
                   registered: dict[str, list[Section]] | None = None, pins: set[str] | frozenset[str] = frozenset(),
                   previous: list[Section] | None = None, node_cap: int | None = None) -> RepairProposal | None:
    """A minimal-change fix for timetable sections that filled up or vanished; never applied here (§6.3 step 11).

    `previous` holds the sections as last seen (e.g. checklist rows), to name the course of a vanished one.
    """
    registered = registered or {}
    index = {s.id: s for c in courses for s in c.sections}
    known = {s.id: s for s in previous or []} | index
    reg_ids = {s.id for secs in registered.values() for s in secs}
    reasons: dict[str, str] = {}
    for sid in current:
        if sid in reg_ids:
            continue
        if sid not in index:
            reasons[sid] = "gone"
        elif index[sid].seats_left <= 0:
            reasons[sid] = "full"
    if not reasons:
        return None
    owner = _owners_of_gone([sid for sid, why in reasons.items() if why == "gone" and sid not in known],
                            current, courses)

    def code_of(sid: str) -> str | None:
        return known[sid].course_code if sid in known else owner.get(sid, (None, None))[0]

    def kind_of(sid: str) -> str | None:
        return known[sid].kind if sid in known else owner.get(sid, (None, None))[1]

    before = {code_of(sid) for sid in current if sid not in reg_ids}
    # A course with no open replacement is held exactly as it is (§4.8: section_full stays a warning), so a
    # proposal never swaps one full section for another or drops a course that 'done' would put back.
    held: dict[str | None, list[Section]] = {}
    for _ in range(len(courses) + 1):
        bad = {sid for sid in reasons if code_of(sid) not in held}
        if not bad:
            return None
        outcome = build_v2([c for c in courses if c.code not in held], prefs,
                           registered=registered | {k: v for k, v in held.items() if k}, pins=set(pins) - bad,
                           current=current, mode="repair", limit=1, exclude=bad, node_cap=node_cap, diagnose=False)
        built = set(outcome.timetables[0].section_ids) if outcome.timetables else set()
        stuck = set()
        for code in before - set(held):
            picked = [index[i] for i in built if index[i].course_code == code]
            touched = [sid for sid in bad if code_of(sid) == code]
            lost_kind = any(kind_of(sid) and kind_of(sid) not in {x.kind for x in picked} for sid in touched)
            if not picked or lost_kind or touched and any(x.seats_left <= 0 and x.id not in pins for x in picked):
                stuck.add(code)
        if not stuck:
            break
        for code in stuck:
            held[code] = [index[i] for i in current if i in index and index[i].course_code == code]
    else:
        return None
    # A held course keeps every current id, a vanished one too, so 'done' warns about it (section_gone)
    # instead of the proposal quietly leaving the course without its practice.
    kept = {sid for sid in current if sid not in reg_ids and code_of(sid) in held and code_of(sid) is not None}
    new_ids = sorted(built | kept)
    added = [index[i] for i in new_ids if i not in current and i in index]
    # Every section that goes, not only the full one: the student agrees to the whole proposal (R10).
    moved = {sid for sid in current if sid not in reg_ids and sid not in new_ids}
    replaced = {}
    for old in sorted(bad | moved):
        old_code, old_kind = code_of(old), kind_of(old)
        replaced[old] = sorted(n.id for n in added if n.course_code == old_code
                               and (old_kind in (None, "lecture") or n.kind == old_kind))
    unresolved = sorted(code for code in held if code and any(code_of(sid) == code for sid in reasons))
    digest = sha1(("|".join(sorted(current)) + ">" + "|".join(new_ids)).encode()).hexdigest()[:10]
    kinds = {sid: kind_of(sid) for sid in reasons if kind_of(sid)}
    return RepairProposal(id=f"r-{digest}", base_section_ids=sorted(current), section_ids=new_ids,
                          replaced=replaced, reasons=reasons, unresolved=unresolved, kinds=kinds)


def _owners_of_gone(gone: list[str], current: list[str], courses: list[Course]) -> dict[str, tuple[str, str | None]]:
    """Course and kind of timetable sections that vanished from the data, when nothing older names them.

    First a lecture that still lists the id as a child; then the course code the id starts with (SDU ids
    are '{code}-{number}{type}'); only then the one course whose current picks now miss a kind it has.
    The id's last letter gives the kind whenever it maps; inference is the fallback.
    """
    found: dict[str, tuple[str, str | None]] = {}
    cur = set(current)
    for sid in gone:
        for c in courses:
            mine = [s for s in c.sections if s.id in cur]
            missing = sorted({s.kind for s in c.sections} - {s.kind for s in mine}) if mine else []
            if any(s.kind == "lecture" and sid in s.children for s in c.sections):
                found[sid] = (c.code, missing[0] if len(missing) == 1 else None)
                break
        else:
            prefix = sid.split("-")[0]
            incomplete = [c for c in courses
                          if (mine := {s.kind for s in c.sections if s.id in cur})
                          and {s.kind for s in c.sections} - mine]
            if any(c.code == prefix for c in courses):
                found[sid] = (prefix, None)
            elif len(incomplete) == 1 and incomplete[0].code not in {v[0] for v in found.values()}:
                c = incomplete[0]
                missing = sorted({s.kind for s in c.sections} - {s.kind for s in c.sections if s.id in cur})
                found[sid] = (c.code, missing[0] if len(missing) == 1 else None)
        if sid in found and sid[-1:].upper() in ID_SUFFIX_KIND:
            found[sid] = (found[sid][0], ID_SUFFIX_KIND[sid[-1:].upper()])
    return found
