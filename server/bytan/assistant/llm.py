"""Minimal OpenRouter streaming client with tool calls. Used only when OPENROUTER_API_KEY is set."""

import json
from collections.abc import AsyncIterator
from typing import Any

import httpx

from bytan.config import settings

URL = "https://openrouter.ai/api/v1/chat/completions"

SYSTEM_PROMPT = """You are BYTAN, a course registration assistant for one SDU student.
Call the tools for every fact about courses, prerequisites, eligibility, conflicts and timetables.
Never decide eligibility, conflicts or timetables yourself: the tools decide, you explain their results
in plain words, in the language of the student's message. Keep answers short. The student makes the
final choice, and nothing is registered in the SDU portal from here. Never ask for or repeat names or
email addresses."""


class LLMError(RuntimeError):
    pass


async def stream_chat(messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> AsyncIterator[dict[str, Any]]:
    """Yields {"type": "text", "text"} parts while streaming, then at most one
    {"type": "tool_calls", "calls": [{"id", "name", "arguments"}]} part."""
    s = settings()
    body = {"model": s.openrouter_model, "messages": messages, "tools": tools, "stream": True}
    headers = {"Authorization": f"Bearer {s.openrouter_key}"}
    calls: dict[int, dict[str, str]] = {}
    async with httpx.AsyncClient(timeout=60) as client:
        async with client.stream("POST", URL, json=body, headers=headers) as response:
            if response.status_code >= 400:
                await response.aread()
                raise LLMError(f"OpenRouter answered {response.status_code}")
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if payload == "[DONE]":
                    break
                chunk = json.loads(payload)
                choice = (chunk.get("choices") or [{}])[0]
                delta = choice.get("delta") or {}
                if delta.get("content"):
                    yield {"type": "text", "text": delta["content"]}
                for part in delta.get("tool_calls") or []:
                    slot = calls.setdefault(part.get("index", 0), {"id": "", "name": "", "arguments": ""})
                    slot["id"] = part.get("id") or slot["id"]
                    function = part.get("function") or {}
                    slot["name"] += function.get("name") or ""
                    slot["arguments"] += function.get("arguments") or ""
    if calls:
        yield {"type": "tool_calls", "calls": [calls[k] for k in sorted(calls)]}
