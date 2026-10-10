"""Model provider boundary: the only place a vendor SDK may be imported.

Everything else talks to ``ModelProvider``, so the eval suite runs against a scripted fake.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, ClassVar, Dict, List, Optional, Protocol

if TYPE_CHECKING:
    import httpx


class ProviderError(RuntimeError):
    """Safe provider failure; upstream bodies and credentials never enter this exception."""

    _MESSAGES: ClassVar[Dict[str, str]] = {
        "not_configured": "The assistant model is not configured.",
        "invalid_request": "The assistant model request is invalid.",
        "timeout": "The assistant model request timed out.",
        "rate_limit": "The assistant model is temporarily busy.",
        "unavailable": "The assistant model is unavailable.",
        "unsupported_parameters": "The configured model cannot process this request.",
        "invalid_response": "The assistant model returned an invalid response.",
        "multiple_tool_calls": "The assistant model requested unsupported parallel actions.",
        "refusal": "The assistant model could not answer this request.",
        "truncated": "The assistant model response was incomplete.",
    }

    def __init__(self, code: str):
        self.code = code if code in self._MESSAGES else "unavailable"
        super().__init__(self._MESSAGES[self.code])


@dataclass
class ModelCall:
    """One request to a model. Recorded by the fake provider so evals can assert on it."""

    system: str
    messages: List[Dict[str, Any]]
    tools: List[Dict[str, Any]] = field(default_factory=list)
    response_schema: Optional[Dict[str, Any]] = None
    timeout_seconds: float = 15.0
    max_output_tokens: int = 1024


@dataclass
class ModelResponse:
    """Either a tool call or text, never both.

    Asserting something while still asking for a tool means the assertion was ungrounded.
    """

    text: Optional[str] = None
    tool_name: Optional[str] = None
    tool_arguments: Dict[str, Any] = field(default_factory=dict)
    tool_call_id: Optional[str] = None
    structured: Optional[Dict[str, Any]] = None
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None

    @property
    def wants_tool(self) -> bool:
        return self.tool_name is not None

    def assistant_message(self) -> Dict[str, Any]:
        """Only native, normalized continuation metadata; never hidden provider reasoning."""

        if not self.wants_tool:
            return {"role": "assistant", "content": self.text or ""}
        if not self.tool_call_id:
            raise ProviderError("invalid_response")
        import json

        try:
            arguments = json.dumps(self.tool_arguments, ensure_ascii=False, allow_nan=False)
        except (TypeError, ValueError):
            raise ProviderError("invalid_response") from None
        return {
            "role": "assistant",
            "content": None,
            "tool_calls": [
                {
                    "id": self.tool_call_id,
                    "type": "function",
                    "function": {"name": self.tool_name, "arguments": arguments},
                }
            ],
        }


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


def get_provider(
    name: str = "fake",
    *,
    api_key: str = "",
    model: Optional[str] = None,
    client: Optional[httpx.Client] = None,
) -> ModelProvider:
    """Factory. Real providers are added here and nowhere else."""

    if name == "fake":
        return ScriptedProvider()
    if name == "openrouter":
        from app.ai.orchestration.openrouter import DEFAULT_MODEL, OpenRouterProvider

        return OpenRouterProvider(api_key, model or DEFAULT_MODEL, client=client)
    raise NotImplementedError(
        f"provider {name!r} is not wired up yet. Add it here — and only here, so no other package "
        "imports a vendor SDK."
    )
