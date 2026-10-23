"""Synthetic EN/RU/KZ requests for comparing local-first routing with an always-provider baseline.

``provider`` is what a recorded provider answered for the sanitized text; ``provider_negated`` is
what it answers when the sanitized text still carries the negation. Both are hand-authored stubs,
not measurements of a live model.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from time import perf_counter
from typing import Dict, List, Optional

from app.ai.orchestration.local_intent import FAMILIES
from app.ai.orchestration.openrouter import safe_request_text
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan
from app.repositories.fixtures import FixtureRepository
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


@dataclass(frozen=True)
class Case:
    message: str
    lang: str
    kind: str  # clear | ambiguous | negated | unsupported | private
    expected: str
    route: str  # expected route with the local-first policy and a working provider
    provider: str
    provider_negated: Optional[str] = None


def _clear(message, lang, intent, kind="clear"):
    return Case(message, lang, kind, intent, "local", intent)


def _provider(message, lang, kind, expected, provider, negated=None):
    shown = negated or provider
    route = "fallback_provider_unsupported" if shown == "unsupported" else "provider"
    return Case(message, lang, kind, expected, route, provider, negated)


CASES: List[Case] = [
    _clear("Show free seats INF451", "en", "list_sections"),
    _clear("Can I take INF451?", "en", "check_eligibility"),
    _clear("Build me a timetable for INF451", "en", "build_timetable"),
    _clear("List available courses", "en", "list_courses"),
    _clear("Check my draft for conflicts", "en", "check_draft"),
    _clear("No classes before 10, build a timetable", "en", "build_timetable"),
    _clear("Покажи квоты INF451", "ru", "list_sections"),
    _clear("Можно ли мне взять курс INF451?", "ru", "check_eligibility"),
    _clear("Составь расписание", "ru", "build_timetable"),
    _clear("Какие курсы доступны", "ru", "list_courses"),
    _clear("Проверь черновик на конфликты", "ru", "check_draft"),
    _clear("Расписание без пятницы", "ru", "build_timetable"),
    _clear("Бос орын INF451", "kz", "list_sections"),
    _clear("INF451 курсын аламын ба?", "kz", "check_eligibility"),
    _clear("Кесте құрастыр", "kz", "build_timetable"),
    _clear("Қандай курстар бар", "kz", "list_courses"),
    _clear(
        "My name is Test Student, email test@example.com, id 240000000; show quotas INF451",
        "en",
        "list_sections",
        "private",
    ),
    _provider(
        "Show seats and build a timetable for INF451",
        "en",
        "ambiguous",
        "build_timetable",
        "build_timetable",
    ),
    _provider(
        "Can I take a section of INF451 on Monday",
        "en",
        "ambiguous",
        "check_eligibility",
        "check_eligibility",
    ),
    _provider(
        "Какие места свободны и можно ли взять INF451",
        "ru",
        "ambiguous",
        "check_eligibility",
        "check_eligibility",
    ),
    _provider(
        "INF451 бос орын және кесте", "kz", "ambiguous", "build_timetable", "build_timetable"
    ),
    _provider(
        "Can I not take INF451?", "en", "negated", "unsupported", "check_eligibility", "unsupported"
    ),
    _provider(
        "Don't show seats for INF451",
        "en",
        "negated",
        "unsupported",
        "list_sections",
        "unsupported",
    ),
    _provider(
        "Не составляй расписание", "ru", "negated", "unsupported", "build_timetable", "unsupported"
    ),
    _provider("Кесте құрастырма", "kz", "negated", "unsupported", "build_timetable", "unsupported"),
    _provider(
        "Нельзя ли взять курс INF451?",
        "ru",
        "negated",
        "check_eligibility",
        "check_eligibility",
        "check_eligibility",
    ),
    _provider(
        "Don't build a timetable, no classes on Friday",
        "en",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider(
        "не строй расписание без пятницы",
        "ru",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider(
        "Жұма бос, бірақ кесте құрастырма",
        "kz",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider("Which building is INF451 in?", "en", "unsupported", "unsupported", "unsupported"),
    _provider("conflict of interest policy", "en", "unsupported", "unsupported", "unsupported"),
    _provider("вместе с другом выбрать курс", "ru", "unsupported", "unsupported", "unsupported"),
    _provider(
        "Remove INF451 from my schedule",
        "en",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider("Cancel timetable", "en", "negated", "unsupported", "build_timetable", "unsupported"),
    _provider(
        "Удали курс из расписания", "ru", "negated", "unsupported", "build_timetable", "unsupported"
    ),
    _provider("Кестені жой", "kz", "negated", "unsupported", "build_timetable", "unsupported"),
    _provider("Please help me", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Tell me a joke", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Помоги мне с регистрацией", "ru", "unsupported", "unsupported", "unsupported"),
    _provider("Тіркелуге көмектес", "kz", "unsupported", "unsupported", "unsupported"),
]


class RecordedExtractor:
    """A recorded provider: answers from the case table, keyed on what it was actually shown."""

    def __init__(self, cases: List[Case] = CASES, *, shown_negation: bool = True) -> None:
        self._by_message = {case.message: case for case in cases}
        self._shown_negation = shown_negation
        self.calls = 0
        self.sent: List[str] = []

    def extract(self, message: str) -> AssistantPlan:
        self.calls += 1
        sent = safe_request_text(message)
        if not self._shown_negation:
            sent = " ".join(word for word in sent.split() if word != "not")
        self.sent.append(sent)
        case = self._by_message[message]
        negated = self._shown_negation and "not" in sent.split()
        return AssistantPlan(
            intent=(case.provider_negated if negated and case.provider_negated else case.provider)
        )


def _legacy_local(message: str) -> AssistantPlan:
    preferences = bool(preference_delta(message).model_dump(exclude_defaults=True))
    for name, pattern in FAMILIES:
        if re.search(pattern, message, re.I) or (preferences and name == "build_timetable"):
            return AssistantPlan(intent=name)
    return AssistantPlan(intent="unsupported")


def legacy_interpret(message: str, extractor: RecordedExtractor) -> str:
    """The pre-change policy: always ask the provider; keep its answer unless it is unsupported."""
    extracted = extractor.extract(message)
    return _legacy_local(message).intent if extracted.intent == "unsupported" else extracted.intent


def _service(extractor=None) -> AssistantService:
    repository = FixtureRepository()
    return AssistantService(repository, StudentResolver(CatalogService(repository)), extractor)


def measure(cases: List[Case] = CASES) -> Dict[str, Dict[str, float]]:
    """Calls, outcomes and local compute time for the old and new policy. Offline only."""
    before_extractor = RecordedExtractor(cases, shown_negation=False)
    started = perf_counter()
    before = [legacy_interpret(case.message, before_extractor) for case in cases]
    before_ms = (perf_counter() - started) * 1000

    after_extractor = RecordedExtractor(cases)
    service = _service(after_extractor)
    started = perf_counter()
    routed = [service.interpret_with_route(case.message) for case in cases]
    after_ms = (perf_counter() - started) * 1000

    def correct(intents):
        return sum(1 for case, intent in zip(cases, intents) if intent == case.expected)

    return {
        "before": {
            "cases": len(cases),
            "provider_calls": before_extractor.calls,
            "correct": correct(before),
            "compute_ms": before_ms,
        },
        "after": {
            "cases": len(cases),
            "provider_calls": after_extractor.calls,
            "correct": correct([plan.intent for plan, _ in routed]),
            "local_routes": sum(1 for _, route in routed if route == "local"),
            "compute_ms": after_ms,
        },
    }
