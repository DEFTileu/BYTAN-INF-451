"""Privacy-filtered structured intent extraction using OpenRouter."""

import json
import re
from typing import Protocol

import httpx
from pydantic import ValidationError

from app.ai.schemas.assistant_plan import AssistantPlan

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash"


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
            "section",
            "sections",
            "list",
            "available",
            "offered",
            "да",
            "можно",
            "мне",
            "курс",
            "проверить",
            "жарамды",
            "маған",
            "тексер",
            "ала",
            "аламын",
        }:
            safe.append(token.casefold())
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
                        "Classify intent as list_courses, list_sections, check_eligibility, or "
                        "unsupported. Never extract identifiers, determine eligibility, or "
                        "report catalog facts. Return JSON: {intent}."
                    ),
                },
                {"role": "user", "content": json.dumps({"request": safe_request_text(message)})},
            ],
            "max_tokens": 128,
            "response_format": {"type": "json_object"},
        }
        try:
            response = httpx.post(
                OPENROUTER_URL,
                headers={"Authorization": f"Bearer {self.api_key}"},
                json=body,
                timeout=8.0,
            )
            response.raise_for_status()
            value = response.json()["choices"][0]["message"]["content"]
            return AssistantPlan.model_validate_json(value, strict=True)
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, ValidationError):
            raise RuntimeError("Assistant could not interpret the request") from None
