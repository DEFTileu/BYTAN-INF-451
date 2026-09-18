"""Eval harness helpers.

Scripting a model response is three lines of ``ModelResponse`` construction; these wrappers make a
case read like the conversation it describes.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.ai.orchestration.provider import ModelResponse
from app.ai.schemas.intents import Intent


def extraction(
    intent: Intent,
    *,
    course_codes: Optional[List[str]] = None,
    section_ids: Optional[List[str]] = None,
    preferences: Optional[Dict[str, Any]] = None,
) -> ModelResponse:
    """The model's structured intent/preference extraction for a turn."""

    return ModelResponse(
        structured={
            "intent": intent.value,
            "course_codes": course_codes or [],
            "section_ids": section_ids or [],
            "preferences": preferences,
        }
    )


def tool_call(name: str, **arguments: Any) -> ModelResponse:
    """The model choosing a tool."""

    return ModelResponse(tool_name=name, tool_arguments=arguments)


def says(text: str) -> ModelResponse:
    """The model's final answer."""

    return ModelResponse(text=text)
