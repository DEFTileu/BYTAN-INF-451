"""Typed contracts for the AI layer.

Everything the model emits and everything a tool returns is a Pydantic model. Free-form strings
crossing this boundary are how an assistant starts inventing facts.
"""

from app.ai.schemas.conversation import ConversationState, PreferencesDelta
from app.ai.schemas.intents import Intent, IntentExtraction
from app.ai.schemas.tools import ToolResult, ToolStatus

__all__ = [
    "ConversationState",
    "Intent",
    "IntentExtraction",
    "PreferencesDelta",
    "ToolResult",
    "ToolStatus",
]
