from itertools import product
from string import ascii_uppercase

from bytan.domain.conflicts import find_conflicts
from bytan.domain.periods import EARLY_CUTOFF, period_span, to_minutes
from bytan.schemas import BuildResult, Course, Meeting, Preferences, Section, Variant, VariantMetrics

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"]
NODE_CAP = 20000  # shortcut: plain backtracking, fine for one student's ~5 courses; add pruning if catalogs grow


def _options(course: Course) -> list[tuple[Section, ...]]:
    """Conflict-free picks of one section per kind; open sections only unless a kind has none open."""
    per_kind = []
    for kind in dict.fromkeys(s.kind for s in course.sections):
        same = [s for s in course.sections if s.kind == kind]
        per_kind.append([s for s in same if s.seats_left > 0] or same)
    if not per_kind:
        return []
    return [combo for combo in product(*per_kind) if not find_conflicts(list(combo))]


def _meetings(sections: list[Section]) -> list[Meeting]:
    rows = [Meeting(section_id=s.id, course_code=s.course_code, kind=s.kind, weekday=sl.weekday,
                    start=sl.start, end=sl.end, room=sl.room)
            for s in sections for sl in s.slots]
    return sorted(rows, key=lambda m: (DAYS.index(m.weekday), to_minutes(m.start)))


def _measure(sections: list[Section], prefs: Preferences) -> tuple[int, VariantMetrics]:
    meetings = _meetings(sections)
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
                                meetings=_meetings(sections), metrics=metrics))
    return BuildResult(variants=variants, unplaced=unplaced)
