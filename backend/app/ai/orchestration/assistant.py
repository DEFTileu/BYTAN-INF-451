"""The turn loop: state -> extraction -> tool selection -> engine -> grounded explanation.

Legacy: production chat routes through ``AssistantPlan`` (``AssistantService`` and ``NativeAgent``),
not this class.

The model is never the authority. A failed grounding check returns a safe fallback rather than an
ungrounded sentence.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.ai.orchestration.grounding import GroundingReport, check_grounding
from app.ai.orchestration.provider import ModelCall, ModelProvider, ModelResponse
from app.ai.schemas.conversation import ConversationState, PreferencesDelta, StoredPreferences
from app.ai.schemas.intents import Intent, IntentExtraction
from app.ai.schemas.tools import ToolResult, ToolStatus
from app.ai.tools.registry import TOOL_SPECS, ToolRegistry

PROMPT_PATH = Path(__file__).resolve().parents[1] / "prompts" / "system.md"

#: The failure mode of an academic assistant must be "I don't know", never a confident guess.
UNGROUNDED_FALLBACK = (
    "I can't confirm that from the registration data I have. Ask me again and I'll re-check, "
    "or tell me which course you mean."
)

MAX_TOOL_CALLS = 3


@dataclass
class TurnResult:
    """One turn, with what an eval or a trace needs to judge it."""

    text: str
    intent: Optional[Intent] = None
    tool_results: List[ToolResult] = field(default_factory=list)
    state: Optional[ConversationState] = None
    grounding: Optional[GroundingReport] = None
    model_calls: int = 0

    @property
    def tools_called(self) -> List[str]:
        return [r.tool for r in self.tool_results]

    def claims_eligibility(self) -> bool:
        """Did the answer assert an eligibility verdict? Used by the eval suite."""

        from app.ai.orchestration.grounding import ELIGIBILITY_CLAIMS

        return bool(ELIGIBILITY_CLAIMS.search(self.text))


def load_system_prompt() -> str:
    return PROMPT_PATH.read_text(encoding="utf-8")


def _tool_definitions() -> List[Dict[str, Any]]:
    return [
        {"name": spec.name, "description": spec.description, "parameters": spec.parameters}
        for spec in TOOL_SPECS
    ]


class Assistant:
    """Orchestrates one turn. Stateless: state is passed in and returned."""

    def __init__(
        self,
        provider: ModelProvider,
        registry: Optional[ToolRegistry] = None,
        system_prompt: Optional[str] = None,
    ) -> None:
        self._provider = provider
        self._tools = registry or ToolRegistry()
        self._system = system_prompt if system_prompt is not None else load_system_prompt()

    def ask(self, message: str, state: Optional[ConversationState] = None) -> TurnResult:
        state = state or ConversationState(
            conversation_id="local",
            preferences=StoredPreferences.from_domain(self._tools.preferences),
        )
        messages: List[Dict[str, str]] = [{"role": "user", "content": message}]
        model_calls = 0

        # 1. Extract intent and preferences as structured output.
        extraction_response = self._provider.complete(
            ModelCall(
                system=self._system,
                messages=messages,
                response_schema=IntentExtraction.model_json_schema(),
            )
        )
        model_calls += 1
        extraction = self._parse_extraction(extraction_response)
        if extraction is not None:
            state = state.apply(extraction.preferences)

        if extraction is not None and extraction.intent is Intent.UNSUPPORTED:
            return TurnResult(
                text=(
                    "That's outside what I can do. I can check eligibility, explain why a course "
                    "is locked, find timetable conflicts, build a timetable and recommend courses."
                ),
                intent=Intent.UNSUPPORTED,
                state=state,
                model_calls=model_calls,
            )

        # 2. Let the model pick tools; run each through the deterministic backend.
        tool_results: List[ToolResult] = []
        response: ModelResponse = self._provider.complete(
            ModelCall(system=self._system, messages=messages, tools=_tool_definitions())
        )
        model_calls += 1

        while response.wants_tool and len(tool_results) < MAX_TOOL_CALLS:
            assert response.tool_name is not None
            tools = self._tools.with_preferences(state.preferences.to_domain())
            result = tools.call(response.tool_name, **response.tool_arguments)
            tool_results.append(result)

            if result.status is not ToolStatus.OK:
                # A non-ok status is an answer in itself.
                return TurnResult(
                    text=self._describe_failure(result),
                    intent=extraction.intent if extraction else None,
                    tool_results=tool_results,
                    state=state,
                    model_calls=model_calls,
                )

            if (
                result.tool == "build_timetable"
                and result.data is not None
                and result.data.get("search_complete") is False
                and not result.data.get("found")
            ):
                return TurnResult(
                    text=(
                        "The timetable search reached its limit before finding a schedule. "
                        "I can't confirm whether this selection is feasible. "
                        "Try a smaller selection or different preferences."
                    ),
                    intent=extraction.intent if extraction else None,
                    tool_results=tool_results,
                    state=state,
                    model_calls=model_calls,
                )

            if result.tool == "update_preferences" and result.data is not None:
                state = state.apply(PreferencesDelta.model_validate(result.data["preferences"]))

            messages = [
                *messages,
                {"role": "tool", "content": result.model_dump_json(exclude_none=True)},
            ]
            response = self._provider.complete(
                ModelCall(system=self._system, messages=messages, tools=_tool_definitions())
            )
            model_calls += 1

        # 3. The explanation may only restate the structured result.
        text = response.text or ""
        report = check_grounding(text, tool_results)
        if not report.grounded:
            text = UNGROUNDED_FALLBACK

        return TurnResult(
            text=text,
            intent=extraction.intent if extraction else None,
            tool_results=tool_results,
            state=state,
            grounding=report,
            model_calls=model_calls,
        )

    @staticmethod
    def _parse_extraction(response: ModelResponse) -> Optional[IntentExtraction]:
        """Validate the model's structured output.

        Malformed output becomes "no extraction", never a regex repair that would encode a
        plausible wrong value.
        """

        if response.structured is None:
            return None
        try:
            return IntentExtraction.model_validate(response.structured)
        except Exception:
            return None

    @staticmethod
    def _describe_failure(result: ToolResult) -> str:
        message = result.message or "something went wrong"
        if result.status is ToolStatus.INSUFFICIENT_DATA:
            return f"I don't have what I need for that: {message}."
        if result.status is ToolStatus.VALIDATION_ERROR:
            return f"I need something more specific: {message}."
        return f"That check failed on my side ({message}). Trying again may help."


def entities_mentioned(results: Sequence[ToolResult]) -> List[str]:
    """Course codes present in tool results. Used by traces and evals."""

    from app.ai.orchestration.grounding import _tool_text, entities_in

    courses, sections = entities_in(_tool_text(results).upper())
    return sorted(courses | sections)
