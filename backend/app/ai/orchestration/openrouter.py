"""OpenRouter HTTP adapters for filtered intent extraction and native tool calling."""

from __future__ import annotations

import json
import math
import re
from time import monotonic
from typing import Any, Dict, List, Literal, Optional, Protocol

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.ai.orchestration.provider import ModelCall, ModelResponse, ProviderError
from app.ai.orchestration.schedule_preferences import preference_delta, remove_preference_spans
from app.ai.schemas.assistant_plan import AssistantPlan

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash"


class _FunctionCall(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    name: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    arguments: str = Field(max_length=16000)


class _NativeCall(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")
    type: Literal["function"]
    function: _FunctionCall
    # Some OpenRouter routes (e.g. Cohere) number each tool call.
    index: Optional[int] = None


class _Message(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    role: Literal["user", "assistant", "tool"]
    content: Optional[str] = Field(default=None, max_length=16000)
    tool_calls: Optional[List[_NativeCall]] = Field(default=None, min_length=1, max_length=1)
    tool_call_id: Optional[str] = Field(default=None, min_length=1, max_length=128)

    @model_validator(mode="after")
    def validate_role(self):
        if self.role == "assistant":
            if self.tool_call_id is not None or (self.tool_calls is None and self.content is None):
                raise ValueError("invalid assistant message")
        elif self.tool_calls is not None or self.content is None:
            raise ValueError("invalid content message")
        if (self.role == "tool") != (self.tool_call_id is not None):
            raise ValueError("invalid tool result")
        return self


class _FunctionSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    name: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    description: str = Field(min_length=1, max_length=2000)
    parameters: Dict[str, Any]


def _json_object(value: str) -> Dict[str, Any]:
    def invalid_constant(constant):
        raise ValueError("non-JSON constant")

    def unique_object(pairs):
        result = {}
        for key, item in pairs:
            if key in result:
                raise ValueError("duplicate JSON key")
            result[key] = item
        return result

    parsed = json.loads(value, parse_constant=invalid_constant, object_pairs_hook=unique_object)
    if not isinstance(parsed, dict):
        raise ValueError("arguments must be an object")
    return parsed


def _messages(call: ModelCall) -> List[Dict[str, Any]]:
    if not isinstance(call.system, str) or not 1 <= len(call.system) <= 16000:
        raise ProviderError("invalid_request")
    if not 1 <= len(call.messages) <= 30:
        raise ProviderError("invalid_request")
    normalized: List[Dict[str, Any]] = [{"role": "system", "content": call.system}]
    outstanding = None
    used_ids = set()
    for raw in call.messages:
        message = _Message.model_validate(raw)
        if message.tool_calls:
            if outstanding is not None:
                raise ProviderError("invalid_request")
            native = message.tool_calls[0]
            if native.id in used_ids:
                raise ProviderError("invalid_request")
            _json_object(native.function.arguments)
            outstanding = native.id
            used_ids.add(native.id)
        elif message.role == "tool":
            if message.tool_call_id != outstanding:
                raise ProviderError("invalid_request")
            outstanding = None
        elif outstanding is not None:
            raise ProviderError("invalid_request")
        normalized.append(message.model_dump(exclude_none=True))
    if outstanding is not None:
        raise ProviderError("invalid_request")
    if len(json.dumps(normalized, ensure_ascii=False)) > 64000:
        raise ProviderError("invalid_request")
    return normalized


class OpenRouterProvider:
    """Single native call or final text, with server-owned schemas and no execution/retries."""

    name = "openrouter"

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_MODEL,
        *,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self._api_key = api_key
        self.model = model or DEFAULT_MODEL
        self._client = client

    def complete(self, call: ModelCall) -> ModelResponse:
        if not self._api_key.strip():
            raise ProviderError("not_configured")
        try:
            if (
                isinstance(call.timeout_seconds, bool)
                or not math.isfinite(call.timeout_seconds)
                or call.timeout_seconds <= 0
                or isinstance(call.max_output_tokens, bool)
                or not isinstance(call.max_output_tokens, int)
                or not 1 <= call.max_output_tokens <= 2048
                or len(call.tools) > 20
            ):
                raise ProviderError("invalid_request")
            messages = _messages(call)
            specs = [_FunctionSpec.model_validate(spec) for spec in call.tools]
            if len({spec.name for spec in specs}) != len(specs):
                raise ProviderError("invalid_request")
            body: Dict[str, Any] = {
                "model": self.model,
                "messages": messages,
                "max_tokens": call.max_output_tokens,
                "reasoning": {"enabled": False},
                "provider": {"require_parameters": True},
                "temperature": 0,
            }
            if specs:
                body["tools"] = [
                    {"type": "function", "function": spec.model_dump()} for spec in specs
                ]
                body["tool_choice"] = "auto"
                body["parallel_tool_calls"] = False
            if call.response_schema is not None:
                body["response_format"] = {
                    "type": "json_schema",
                    "json_schema": {
                        "name": "bytan_assistant_response",
                        "strict": True,
                        "schema": call.response_schema,
                    },
                }
            if len(json.dumps(body, allow_nan=False, ensure_ascii=False)) > 128000:
                raise ProviderError("invalid_request")
        except (ValidationError, TypeError, ValueError, OverflowError, RecursionError):
            raise ProviderError("invalid_request") from None

        timeout = min(15.0, float(call.timeout_seconds))
        started = monotonic()
        try:
            stream = self._client.stream if self._client is not None else httpx.stream
            with stream(
                "POST",
                OPENROUTER_URL,
                headers={"Authorization": f"Bearer {self._api_key}"},
                json=body,
                timeout=httpx.Timeout(timeout / 4),
            ) as response:
                if monotonic() - started >= timeout:
                    raise ProviderError("timeout")
                if response.status_code == 429:
                    raise ProviderError("rate_limit")
                if response.status_code in {400, 404, 422}:
                    raise ProviderError("unsupported_parameters")
                response.raise_for_status()
                content = bytearray()
                for chunk in response.iter_bytes():
                    if monotonic() - started >= timeout:
                        raise ProviderError("timeout")
                    if len(content) + len(chunk) > 64000:
                        raise ProviderError("invalid_response")
                    content.extend(chunk)
                payload = json.loads(content)
        except httpx.TimeoutException:
            raise ProviderError("timeout") from None
        except httpx.HTTPError:
            raise ProviderError("unavailable") from None
        except (ValueError, TypeError):
            raise ProviderError("invalid_response") from None

        try:
            return self._parse(payload, call)
        except (
            ValidationError,
            KeyError,
            IndexError,
            TypeError,
            ValueError,
            AttributeError,
            RecursionError,
        ):
            raise ProviderError("invalid_response") from None

    @staticmethod
    def _parse(payload: Any, call: ModelCall) -> ModelResponse:
        choices = payload["choices"]
        if not isinstance(choices, list) or len(choices) != 1:
            raise ProviderError("invalid_response")
        choice = choices[0]
        finish = choice.get("finish_reason")
        if finish == "length":
            raise ProviderError("truncated")
        if finish == "content_filter":
            raise ProviderError("refusal")
        message = choice["message"]
        if message.get("role") != "assistant":
            raise ProviderError("invalid_response")
        if message.get("refusal"):
            raise ProviderError("refusal")
        usage = payload.get("usage") or {}

        def token_count(key):
            value = usage.get(key)
            return value if type(value) is int and value >= 0 else None

        counts = {
            "input_tokens": token_count("prompt_tokens"),
            "output_tokens": token_count("completion_tokens"),
        }
        native_calls = message.get("tool_calls")
        if native_calls is not None and not isinstance(native_calls, list):
            raise ProviderError("invalid_response")
        if native_calls:
            if len(native_calls) != 1:
                raise ProviderError("multiple_tool_calls")
            if finish != "tool_calls" or not call.tools:
                raise ProviderError("invalid_response")
            native = _NativeCall.model_validate(native_calls[0])
            used_ids = {
                record["id"] for entry in call.messages for record in entry.get("tool_calls", [])
            }
            if native.id in used_ids:
                raise ProviderError("invalid_response")
            return ModelResponse(
                tool_name=native.function.name,
                tool_arguments=_json_object(native.function.arguments),
                tool_call_id=native.id,
                **counts,
            )
        if finish != "stop":
            raise ProviderError("invalid_response")
        text = message.get("content")
        if not isinstance(text, str) or not text.strip() or len(text) > 16000:
            raise ProviderError("invalid_response")
        if call.response_schema is not None:
            return ModelResponse(structured=_json_object(text), **counts)
        return ModelResponse(text=text, **counts)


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
    "no": "not",
    "never": "not",
    "cannot": "not",
    "не": "not",
    "нет": "not",
    "нельзя": "not",
    "емес": "not",
    "жоқ": "not",
    "болмайды": "not",
    "remove": "not",
    "cancel": "not",
    "drop": "not",
    "stop": "not",
    "avoid": "not",
    "skip": "not",
    "delete": "not",
    "exclude": "not",
    "nothing": "not",
    "убери": "not",
    "удали": "not",
    "отмени": "not",
    "убрать": "not",
    "удалить": "not",
    "пропусти": "not",
    "жой": "not",
    "болдырма": "not",
    "өшір": "not",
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
    has_preference = bool(preference_delta(message).model_dump(exclude_defaults=True))
    message = remove_preference_spans(message)
    # Negation changes the request ("can I not take"), so it is kept as a single "not" token.
    message = re.sub(r"(?i)\b(can)['’]?t\b", r"\1 not", message)
    message = re.sub(r"(?i)\b(?:don|doesn|won|isn|shouldn)['’]?t\b", " not ", message)
    message = re.sub(r"(?i)\b(?:құрастыр|құр|тексер)(?:ма|ме)\w*|\bкөрсетпе\w*", " not ", message)
    tokens = re.findall(r"[^\W_]+", message, re.UNICODE)
    safe = []
    for token in tokens:
        if token.casefold() in {
            "not",
            "no",
            "never",
            "cannot",
            "не",
            "нет",
            "нельзя",
            "емес",
            "жоқ",
            "болмайды",
            "remove",
            "cancel",
            "drop",
            "stop",
            "avoid",
            "skip",
            "delete",
            "exclude",
            "nothing",
            "убери",
            "удали",
            "отмени",
            "убрать",
            "удалить",
            "пропусти",
            "жой",
            "болдырма",
            "өшір",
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
    if has_preference:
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
                        'The word "not" marks a negated request; classify a request that '
                        "negates the action as unsupported. "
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
