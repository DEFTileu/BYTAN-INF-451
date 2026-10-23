"""Local intent classification with an explicit confidence, so the paid model is a fallback."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan

NEGATION = re.compile(
    r"(?<![\w'])(?:not|no|never|without|cannot|(?:can|don|doesn|won|isn|shouldn)['’]?t|"
    r"не|нет|нельзя|без|емес|жоқ|болмайды)(?![\w'])|"
    r"(?:құрастыр|құр|тексер)(?:ма|ме)|көрсетпе",
    re.IGNORECASE,
)

_FAMILIES = (
    ("check_draft", r"conflict|check.*draft|конфликт|проверь.*черновик"),
    (
        "build_timetable",
        r"schedule|timetable|build|make.*plan|расписан|\bрасп\b|собери|составь|построй|"
        r"кесте|құрастыр|құр\b",
    ),
    ("list_sections", r"section|quota|seat|групп|секц|квот|мест|орын|бөлім"),
    ("list_courses", r"list courses|available courses|what courses|какие курсы|қандай курс"),
    (
        "check_eligibility",
        r"eligible|can i take|prerequisite|жарам|аламын|можно.*(?:взять|курс)|"
        r"пререквизит|доступен",
    ),
)


@dataclass(frozen=True)
class LocalIntent:
    plan: AssistantPlan  # the safe fallback when confidence is low; unsupported if negated
    confidence: Literal["high", "low"]
    reason: Literal["single_match", "no_match", "negated", "multiple_intents"]


def classify_locally(message: str) -> LocalIntent:
    """High confidence only for one unnegated intent family; anything else is left to a fallback.

    Even a high-confidence result only picks a tool. Eligibility, conflicts and timetables are
    still decided by the services that tool calls.
    """
    preferences = bool(preference_delta(message).model_dump(exclude_defaults=True))
    matched = [
        name
        for name, pattern in _FAMILIES
        if re.search(pattern, message, re.I) or (preferences and name == "build_timetable")
    ]
    # A draft check naturally mentions the schedule; the more specific intent wins.
    if "check_draft" in matched:
        matched = [name for name in matched if name != "build_timetable"]
    if not matched:
        return LocalIntent(AssistantPlan(intent="unsupported"), "low", "no_match")
    picked = AssistantPlan(intent=matched[0])
    # Preference phrasing such as "no classes on Friday" carries its own negation.
    if not preferences and NEGATION.search(message):
        return LocalIntent(AssistantPlan(intent="unsupported"), "low", "negated")
    if len(matched) > 1:
        return LocalIntent(picked, "low", "multiple_intents")
    return LocalIntent(picked, "high", "single_match")
