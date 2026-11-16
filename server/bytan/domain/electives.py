"""Facts and ranking for the options of one elective slot (spec §6.4, ADR-0004).

The rank is a sum of named signals; every option carries the signals that fired. Credits never
take part (ADR-0004, update 2026-10-07).
"""

from __future__ import annotations

import re

from bytan.catalog import Student
from bytan.domain.eligibility import check_course
from bytan.domain.timetable import HardFilters, build_v2, bundles, clash, intervals
from bytan.schemas import (
    Course,
    ElectiveFacts,
    ElectiveOption,
    ElectiveOptionsView,
    InterestTag,
    PlanPreferences,
    Section,
    Signal,
)

WEIGHTS = {"interest": 2, "fits_unchanged": 3, "unlocks": 1, "seats_open": 1, "low_seats": -1}
LOW_SEATS = 2

# Titles only: the data has no course descriptions. Lowercase stems, each matched from the start of a word,
# so 'графи' finds 'графика' but not 'криптография'. A leading '=' means the whole word ('ux', not 'linux').
KEYWORDS: dict[str, tuple[str, ...]] = {
    "ai_ml": ("machine learning", "artificial intelligence", "neural", "deep learning", "intelligent",
              "машинное обучение", "искусственный интеллект", "нейрон", "машиналық оқыту", "жасанды интеллект"),
    "data": ("data", "analytics", "statistic", "данных", "аналитик", "деректер", "дерекқор"),
    "web": ("web", "internet", "frontend", "backend", "веб", "интернет"),
    "mobile": ("mobile", "android", "=ios", "мобильн", "мобильді"),
    "security": ("security", "cryptograph", "cyber", "безопасност", "криптограф", "қауіпсіздік"),
    "systems_networks": ("operating system", "network", "distributed", "cloud", "computer architecture",
                         "операционн", "сети", "сетев", "распределен", "облачн", "желі", "операциялық"),
    "graphics_games": ("graphics", "game", "gaming", "computer vision", "график", "графическ", "компьютерная графи",
                       "игр", "ойын"),
    "math": ("math", "calculus", "algebra", "discrete", "probability", "математ", "алгебр", "дискретн",
             "вероятност", "ықтималдық"),
    "business_management": ("management", "business", "project management", "entrepreneur", "economics",
                            "marketing", "менеджмент", "бизнес", "управлен", "управление проект", "экономик",
                            "басқару", "кәсіпкер"),
    "design_hci": ("design", "user interface", "interaction", "=ux", "дизайн", "интерфейс"),
    "humanities": ("history", "philosophy", "psychology", "sociology", "culture", "literature", "foreign language",
                   "linguistic", "истори", "философ", "психолог", "социолог", "культур", "литератур",
                   "иностранный язык", "лингвист", "тарих", "мәдениет"),
}
_PATTERNS = {
    tag: [re.compile(rf"(?<!\w){re.escape(stem[1:])}(?!\w)" if stem.startswith("=") else rf"(?<!\w){re.escape(stem)}")
          for stem in stems]
    for tag, stems in KEYWORDS.items()
}


def tags_for(title: str) -> list[InterestTag]:
    low = title.casefold().replace("-", " ")
    return [tag for tag, patterns in _PATTERNS.items() if any(p.search(low) for p in patterns)]


def option_facts(
    option: ElectiveOption,
    course: Course | None,
    *,
    student: Student,
    planned: set[str],
    interests: list[str],
    curriculum: list[Course],
    plan_courses: list[Course],
    timetable: list[str],
    registered: dict[str, list[Section]] | None = None,
    prefs: PlanPreferences | None = None,
    provisional: frozenset[str] | set[str] = frozenset(),
) -> ElectiveFacts:
    prefs = prefs or PlanPreferences()
    registered = registered or {}
    sections = course.sections if course else []
    why_code, why_params, waiting = "open", {}, []
    if course is None:
        eligible, reason, why_code = None, "BYTAN has no course data for this option. Check it in the SDU portal", "no_course_data"
    elif not option.available:
        eligible, reason, why_code = False, "The portal does not offer this option right now", "not_offered"
    else:
        check = check_course(course, student, planned, provisional)
        eligible, reason, why_code, why_params, waiting = (check.eligible, check.reason, check.reason_code,
                                                           check.params, check.provisional_for)

    fits = fits_unchanged = False
    if course and sections and eligible is not False:
        index = {s.id: s for c in plan_courses for s in c.sections}
        held = [index[i] for i in timetable if i in index] + [s for secs in registered.values() for s in secs]
        filters = HardFilters(prefs, set(), set())
        fits_unchanged = any(not filters.violations(course, b) and not clash(intervals(b), intervals(held))
                             for b in bundles(course))
        trial = build_v2([c for c in plan_courses if c.code != course.code] + [course], prefs,
                         registered=registered, limit=1, diagnose=False)
        fits = bool(trial.timetables) and course.code not in {u.code for u in trial.unplaced}

    unlocks = sorted(c.code for c in curriculum
                     if course and course.code in c.requires and c.code not in student.passed)
    tags = tags_for(option.title or (course.title if course else ""))
    signals: list[Signal] = []
    for tag in tags:
        if tag in interests:
            signals.append(Signal(name="interest", weight=WEIGHTS["interest"], detail=tag, params={"tag": tag}))
    if fits_unchanged:
        signals.append(Signal(name="fits_unchanged", weight=WEIGHTS["fits_unchanged"]))
    for code in unlocks:
        signals.append(Signal(name="unlocks", weight=WEIGHTS["unlocks"], detail=code, params={"course": code}))
    if any(s.seats_left > 0 for s in sections):
        signals.append(Signal(name="seats_open", weight=WEIGHTS["seats_open"]))
    if sections and all(s.seats_left <= LOW_SEATS for s in sections):
        signals.append(Signal(name="low_seats", weight=WEIGHTS["low_seats"]))
    return ElectiveFacts(
        code=option.code, title=option.title or (course.title if course else option.code),
        credits=option.credits or (course.credits if course else 0), ects=option.ects, language=option.language,
        eligible=eligible, reason=reason, reason_code=why_code, params=why_params, provisional_for=waiting,
        has_sections=bool(sections),
        seats_left=sum(s.seats_left for s in sections), fits=fits, fits_unchanged=fits_unchanged,
        unlocks=unlocks, tags=tags, signals=signals, score=sum(s.weight for s in signals),
    )


def rank(slot: str, facts: list[ElectiveFacts]) -> ElectiveOptionsView:
    """Known-eligible by score, then unknown prerequisites last; ineligible ones apart, with their reason."""
    ranked = [f for f in facts if f.eligible is not False]
    ranked.sort(key=lambda f: (f.eligible is None, -f.score, f.code))
    unavailable = sorted((f for f in facts if f.eligible is False), key=lambda f: f.code)
    return ElectiveOptionsView(slot=slot, ranked=ranked, unavailable=unavailable)
