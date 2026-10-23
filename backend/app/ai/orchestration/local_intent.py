"""Local intent classification with an explicit confidence, so the paid model is a fallback."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from app.ai.orchestration.schedule_preferences import preference_delta, remove_preference_spans
from app.ai.schemas.assistant_plan import AssistantPlan

NEGATION = re.compile(
    r"(?<![\w'])(?:not|no|never|without|cannot|(?:can|don|doesn|won|isn|shouldn)['’]?t|"
    r"не|нет|нельзя|без|емес|жоқ|болмайды)(?![\w'])|"
    r"(?:құрастыр|құр|тексер)(?:ма|ме)|көрсетпе",
    re.IGNORECASE,
)

FAMILIES = (
    (
        "check_draft",
        r"\bconflicts?\b(?!\s+of\s+interest)|\bcheck\w*\b.*\bdraft\b|(?<!\w)конфликт\w*|"
        r"проверь.*черновик",
    ),
    (
        "build_timetable",
        r"\b(?:schedule|timetable|build)\b|\bmake\b.*\bplan\b|(?<!\w)расписан\w*|"
        r"(?<!\w)расп(?!\w)|(?<!\w)(?:собери|составь|построй)(?!\w)|(?<!\w)кесте\w*|"
        r"(?<!\w)құрастыр\w*|(?<!\w)құр(?!\w)",
    ),
    (
        "list_sections",
        r"\b(?:sections?|quotas?|seats?)\b|(?<!\w)(?:групп|секци|квот|орын|бөлім)\w*|"
        r"(?<!\w)мест(?:а|о|ах|у|ам)?(?!\w)",
    ),
    ("list_courses", r"list courses|available courses|what courses|какие курсы|қандай курс"),
    (
        "check_eligibility",
        r"\beligible\b|\bcan i take\b|\bprerequisites?\b|жарам|аламын|"
        r"можно.*(?:взять|курс)|пререквизит|доступен",
    ),
)

# Verbs that act on, or remove, something the request names. A keyword next to them is not a
# request for that keyword's tool.
MODIFIERS = re.compile(
    r"\b(?:remove|cancel|drop|stop|avoid|skip|delete|exclude|nothing)\b|"
    r"(?<!\w)(?:убери\w*|удали\w*|отмен\w*|убрать|удалить|пропусти\w*|не нужно|"
    r"жой\w*|болдырма\w*|өшір\w*|алып\s+таста\w*)",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class LocalIntent:
    plan: AssistantPlan  # the safe fallback when confidence is low; unsupported if negated
    confidence: Literal["high", "low"]
    reason: Literal["single_match", "no_match", "negated", "multiple_intents"]
    candidate: AssistantPlan  # first keyword family, if any


def classify_locally(message: str) -> LocalIntent:
    """High confidence only for one unnegated intent family; anything else is left to a fallback.

    Even a high-confidence result only picks a tool. Eligibility, conflicts and timetables are
    still decided by the services that tool calls.
    """
    preferences = bool(preference_delta(message).model_dump(exclude_defaults=True))
    matched = [
        name
        for name, pattern in FAMILIES
        if re.search(pattern, message, re.I) or (preferences and name == "build_timetable")
    ]
    # A draft check naturally mentions the schedule; the more specific intent wins.
    if "check_draft" in matched:
        matched = [name for name in matched if name != "build_timetable"]
    if not matched:
        unsupported = AssistantPlan(intent="unsupported")
        return LocalIntent(unsupported, "low", "no_match", unsupported)
    picked = AssistantPlan(intent=matched[0])
    # Negation inside a preference phrase ("no classes on Friday") belongs to that preference.
    remainder = remove_preference_spans(message)
    if NEGATION.search(remainder) or MODIFIERS.search(remainder):
        return LocalIntent(AssistantPlan(intent="unsupported"), "low", "negated", picked)
    if len(matched) > 1:
        return LocalIntent(picked, "low", "multiple_intents", picked)
    return LocalIntent(picked, "high", "single_match", picked)
