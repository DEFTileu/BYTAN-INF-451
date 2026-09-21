"""BYTAN tools — the only way the assistant reaches a fact.

Each tool takes typed input, calls **one** application service, and returns a ``ToolResult`` with
one of four statuses. A tool never touches the database or ``app.domain`` directly, never reaches
the SDU portal, and never returns a credential, a raw payload or identifying student data.

There is deliberately no tool that submits a registration. BYTAN produces a plan; the student
registers themselves.
"""

from app.ai.tools.registry import TOOL_SPECS, ToolRegistry, ToolSpec

__all__ = ["TOOL_SPECS", "ToolRegistry", "ToolSpec"]
