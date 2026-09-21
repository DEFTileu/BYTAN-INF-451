"""BYTAN tools: the only way the assistant reaches a fact.

Each takes typed input, calls one service, and returns a ``ToolResult``. There is deliberately no
tool that submits a registration.
"""

from app.ai.tools.registry import TOOL_SPECS, ToolRegistry, ToolSpec

__all__ = ["TOOL_SPECS", "ToolRegistry", "ToolSpec"]
