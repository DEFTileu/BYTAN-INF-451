"""Privacy-filtered structured intent extraction using OpenRouter."""

import json
import re
from typing import Protocol

import httpx
from pydantic import ValidationError

from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash"
_INTENT_WORDS = {
    "бос": "free",
    "орын": "seats",
    "квота": "quota",
    "квоты": "quotas",
    "места": "seats",
    "мест": "seats",
    "свободные": "free",
    "покажи": "show",
    "қандай": "what",
    "какие": "what",
    "курстар": "courses",
    "курсы": "courses",
    "секции": "sections",
    "расписание": "timetable",
    "расписания": "timetable",
    "составь": "build",
    "построй": "build",
    "собери": "build",
    "расп": "timetable",
    "расписан": "timetable",
    "құрастыр": "build",
    "жасап": "build",
    "кесте": "timetable",
    "құр": "build",
    "конфликты": "conflicts",
    "проверь": "check",
    "черновик": "draft",
}


class PlanExtractor(Protocol):
    def extract(self, message: str) -> AssistantPlan: ...


def safe_request_text(message: str) -> str:
    """Send intent vocabulary only; identifiers and arbitrary personal prose are discarded."""
    message = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", " ", message)
    message = re.sub(r"(?<!\w)\d{5,}(?!\w)", " ", message)
    message = re.sub(r"(?i)(?:my name is|меня зовут|менің атым)\s+[^,.;\n]+", " ", message)
    message = re.sub(r"(?i)\b(?:transcript|academic record)\b.*$", " ", message, flags=re.S)
    message = re.sub(
        r"(?i)\b(?:passed|completed|took|failed|grade|баға|өттім)\b"
        r"[^,.;\n]*",
        " ",
        message,
    )
    tokens = re.findall(r"[^\W_]+", message, re.UNICODE)
    safe = []
    for token in tokens:
        if token.casefold() in {
            "can",
            "i",
            "take",
            "course",
            "eligible",
            "eligibility",
            "prerequisite",
            "check",
            "am",
            "is",
            "this",
            "for",
            "me",
            "recommend",
            "schedule",
            "timetable",
            "build",
            "make",
            "create",
            "draft",
            "conflict",
            "conflicts",
            "расписание",
            "расписания",
            "составь",
            "построй",
            "собери",
            "расп",
            "расписан",
            "құрастыр",
            "жасап",
            "кесте",
            "құр",
            "конфликты",
            "проверь",
            "черновик",
            "section",
            "sections",
            "quota",
            "quotas",
            "seats",
            "free",
            "remaining",
            "what",
            "courses",
            "show",
            "list",
            "available",
            "offered",
            "да",
            "можно",
            "мне",
            "какие",
            "курсы",
            "покажи",
            "секции",
            "квоты",
            "места",
            "мест",
            "свободные",
            "қандай",
            "курстар",
            "орын",
            "квота",
            "бос",
            "курс",
            "проверить",
            "жарамды",
            "маған",
            "тексер",
            "ала",
            "аламын",
        }:
            safe.append(_INTENT_WORDS.get(token.casefold(), token.casefold()))
    if preference_delta(message).model_dump(exclude_defaults=True):
        safe.extend(["build", "timetable"])
    return " ".join(safe)


class OpenRouterPlanExtractor:
    def __init__(self, api_key: str, model: str = DEFAULT_MODEL) -> None:
        self.api_key = api_key
        self.model = model or DEFAULT_MODEL

    def extract(self, message: str) -> AssistantPlan:
        if not self.api_key:
            raise RuntimeError("Assistant model is not configured")
        body = {
            "model": self.model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Classify intent as list_courses, list_sections, check_eligibility, "
                        "build_timetable, check_draft, or unsupported. "
                        "Requests to build/change a schedule mean build_timetable; requests to "
                        "check a draft or timetable conflicts mean check_draft. "
                        "Requests for quotas or remaining seats mean list_sections. "
                        "Never extract identifiers, determine eligibility, or "
                        "report catalog facts. Return JSON: {intent}."
                    ),
                },
                {"role": "user", "content": json.dumps({"request": safe_request_text(message)})},
            ],
            "max_tokens": 512,
            "reasoning": {"enabled": False},
            "provider": {"require_parameters": True},
            "temperature": 0,
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "bytan_assistant_intent",
                    "strict": True,
                    "schema": AssistantPlan.model_json_schema(),
                },
            },
        }
        try:
            response = httpx.post(
                OPENROUTER_URL,
                headers={"Authorization": f"Bearer {self.api_key}"},
                json=body,
                timeout=15.0,
            )
            response.raise_for_status()
            value = response.json()["choices"][0]["message"]["content"]
            return AssistantPlan.model_validate_json(value, strict=True)
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, ValidationError):
            raise RuntimeError("Assistant could not interpret the request") from None
