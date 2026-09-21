"""Model provider boundary: the only place a vendor SDK may be imported.

Everything else talks to ``ModelProvider``, so the eval suite runs against a scripted fake.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Protocol


@dataclass
class ModelCall:
    """One request to a model. Recorded by the fake provider so evals can assert on it."""

    system: str
    messages: List[Dict[str, str]]
    tools: List[Dict[str, Any]] = field(default_factory=list)
    response_schema: Optional[Dict[str, Any]] = None


@dataclass
class ModelResponse:
    """Either a tool call or text, never both.

    Asserting something while still asking for a tool means the assertion was ungrounded.
    """

    text: Optional[str] = None
    tool_name: Optional[str] = None
    tool_arguments: Dict[str, Any] = field(default_factory=dict)
    structured: Optional[Dict[str, Any]] = None
    input_tokens: int = 0
    output_tokens: int = 0

    @property
    def wants_tool(self) -> bool:
        return self.tool_name is not None


class ModelProvider(Protocol):
    """Implemented by the fake provider and by any real vendor adapter."""

    name: str

    def complete(self, call: ModelCall) -> ModelResponse:  # pragma: no cover - protocol
        ...


class ScriptedProvider:
    """A deterministic fake model.

    Evals script what the model returns, so a failure points at our logic rather than the model's.
    Live-model behaviour is tested separately under the ``live_llm`` marker.
    """

    name = "fake"

    def __init__(self, responses: Optional[List[ModelResponse]] = None) -> None:
        self._responses: List[ModelResponse] = list(responses or [])
        self.calls: List[ModelCall] = []

    def script(self, *responses: ModelResponse) -> ScriptedProvider:
        self._responses.extend(responses)
        return self

    def complete(self, call: ModelCall) -> ModelResponse:
        self.calls.append(call)
        if not self._responses:
            raise AssertionError(
                "ScriptedProvider ran out of scripted responses — the assistant made more model "
                "calls than the test expected."
            )
        return self._responses.pop(0)


def get_provider(name: str = "fake") -> ModelProvider:
    """Factory. Real providers are added here and nowhere else."""

    if name == "fake":
        return ScriptedProvider()
    raise NotImplementedError(
        f"provider {name!r} is not wired up yet. Add it here — and only here, so no other package "
        "imports a vendor SDK."
    )
