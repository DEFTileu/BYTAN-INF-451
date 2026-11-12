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


# "What should I take" is a request to rank courses, which the chat does not do. It is only claimed
# when the catalog-list family is the sole other match, so "recommend me a timetable" or "which
# courses should I take, and show seats" keep their own routing.
_PICK = r"(?:take|register(?:\s+for)?|choose|pick|enrol+|enroll|study|sign\s+up\s+for)"
# A bare "what should I take" asks about courses; "which variant/option/one should I take" or a
# choice between named courses does not, so an object must be a course noun or absent.
_BARE_END = r"(?:\s+(?:this|next|in|for|the|my|during|at)\b[^?.!,]*)?\s*[?.!]?\s*$"
RECOMMENDATION = re.compile(
    rf"\b(?:what|which)\s+(?:\w+\s+){{0,2}}?(?:courses?|classes|subjects|electives)\s+"
    rf"(?:should\s+(?:i|we)|to)\s+{_PICK}\b|"
    rf"\bwhat\s+(?:should\s+(?:i|we)|to)\s+{_PICK}\b{_BARE_END}|"
    r"\bwhat\s+(?:do|would)\s+you\s+(?:recommend|suggest)\b|"
    r"\brecommend\w*\s+(?:me\s+|us\s+)?(?:some\s+|a\s+few\s+|any\s+)?(?:\w+\s+)?"
    r"(?:courses?|classes|subjects|electives)\b|"
    r"\b(?:course|class)\s+recommendations?\b|"
    r"^\W*(?:(?:any|some)\s+)?recommendations?\s*[?.!]?\s*$|"
    r"\bsuggest\w*\s+(?:me\s+|us\s+)?(?:some\s+|a\s+few\s+)?(?:courses|classes|subjects)\b|"
    r"\bhelp\s+me\s+(?:to\s+)?(?:choose|pick|select)\s+(?:my\s+)?(?:courses|classes)\b|"
    r"(?<!\w)что\s+(?:мне\s+)?(?:лучше\s+)?(?:взять|выбрать|записаться|пройти)(?!\w)"
    r"(?:\s+(?:в|на|этом|этот|следующ\w*|семестр\w*|сейчас)(?!\w)[^?.!,]*)?\s*[?.!]?\s*$|"
    r"(?<!\w)какие\s+(?:\w+\s+){0,2}?(?:курсы|предметы|дисциплины)\s+"
    r"(?:мне\s+(?:взять|брать|выбрать|выбирать|пройти|записаться)|"
    r"(?:мне\s+)?(?:стоит|лучше|посоветуешь|порекомендуешь))(?!\w)|"
    r"(?<!\w)(?:посовет|порекоменд|рекоменд)\w*\s+(?:мне\s+)?(?:\w+\s+){0,2}?"
    r"(?:курс|предмет|дисциплин)\w*|"
    r"(?<!\w)(?:посовет|порекоменд|рекоменд)\w*\s*[?.!]?\s*$|"
    r"(?<!\w)предложи\w*\s+(?:мне\s+)?(?:курсы|предметы)(?!\w)|"
    r"(?<!\w)қандай\s+(?:курс|пән)\w*\s+(?:ал(?:уым|ғаным)|алсам\s+(?:екен|дұрыс|жақсы)|"
    r"таңда(?:уым|ғаным)|таңдасам\s+(?:екен|дұрыс|жақсы))\w*|"
    r"(?<!\w)(?:курс|пән)\w*\s+(?:\w+\s+)?(?:ұсын|ұсыныс|кеңес\s+бер)\w*|"
    r"(?<!\w)(?:ұсын|ұсыныс|кеңес\s+бер)\w*\s+(?:\w+\s+)?(?:курс|пән)\w*|"
    r"^\W*(?:маған\s+)?(?:ұсын|ұсыныс|кеңес\s+бер)\w*\s*[?.!]?\s*$",
    re.IGNORECASE,
)
# A named course turns "what should I take" into a question about that course, not a ranking.
COURSE_CODE = re.compile(r"(?<![A-Z0-9])[A-Z]{2,4}\s*-?\s*\d{2,4}(?![A-Z0-9])")


@dataclass(frozen=True)
class LocalIntent:
    plan: AssistantPlan  # the safe fallback when confidence is low; unsupported if negated
    confidence: Literal["high", "low"]
    reason: Literal["single_match", "no_match", "negated", "multiple_intents", "recommendation"]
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
    remainder = remove_preference_spans(message)
    # Negation inside a preference phrase ("no classes on Friday") belongs to that preference.
    negated = bool(NEGATION.search(remainder) or MODIFIERS.search(remainder))
    if (
        not negated
        and set(matched) <= {"list_courses"}
        and RECOMMENDATION.search(message.strip())
        and not COURSE_CODE.search(message.upper())
    ):
        unsupported = AssistantPlan(intent="unsupported")
        return LocalIntent(unsupported, "high", "recommendation", unsupported)
    if not matched:
        unsupported = AssistantPlan(intent="unsupported")
        return LocalIntent(unsupported, "low", "no_match", unsupported)
    picked = AssistantPlan(intent=matched[0])
    if negated:
        return LocalIntent(AssistantPlan(intent="unsupported"), "low", "negated", picked)
    if len(matched) > 1:
        return LocalIntent(picked, "low", "multiple_intents", picked)
    return LocalIntent(picked, "high", "single_match", picked)


def is_recommendation_request(message: str) -> bool:
    """True when the message asks which courses to take, a ranking the chat does not produce."""
    if not RECOMMENDATION.search(message.strip()):
        return False
    return classify_locally(message).reason == "recommendation"
