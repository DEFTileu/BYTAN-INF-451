"""Tool result envelope.

Four statuses, never collapsed into one "error". The assistant must be able to tell "you gave me a
bad argument" from "we have no transcript for you" — a single error status makes both look like a
failure to paper over, and papering over is exactly how an ungrounded answer appears.
"""

from __future__ import annotations

from enum import Enum
from typing import Any, Dict, Optional

from pydantic import BaseModel, Field


class ToolStatus(str, Enum):
    OK = "ok"
    VALIDATION_ERROR = "validation_error"
    INSUFFICIENT_DATA = "insufficient_data"
    SYSTEM_ERROR = "system_error"


class ToolResult(BaseModel):
    """What every BYTAN tool returns.

    ``data`` is present only for ``ok``. ``message`` explains any other status in terms the
    assistant can repeat to the student.
    """

    status: ToolStatus
    tool: str
    data: Optional[Dict[str, Any]] = None
    message: Optional[str] = None
    details: Dict[str, Any] = Field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return self.status is ToolStatus.OK

    @classmethod
    def success(cls, tool: str, data: Dict[str, Any]) -> ToolResult:
        return cls(status=ToolStatus.OK, tool=tool, data=data)

    @classmethod
    def invalid(cls, tool: str, message: str, **details: Any) -> ToolResult:
        return cls(status=ToolStatus.VALIDATION_ERROR, tool=tool, message=message, details=details)

    @classmethod
    def insufficient_data(cls, tool: str, message: str, **details: Any) -> ToolResult:
        return cls(status=ToolStatus.INSUFFICIENT_DATA, tool=tool, message=message, details=details)

    @classmethod
    def failed(cls, tool: str, message: str, **details: Any) -> ToolResult:
        return cls(status=ToolStatus.SYSTEM_ERROR, tool=tool, message=message, details=details)
