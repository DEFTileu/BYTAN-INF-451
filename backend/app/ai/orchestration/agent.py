"""Bounded native selection with persisted human pauses and server-owned factual replies."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from time import monotonic
from typing import Optional

from app.ai.orchestration.agent_context import safe_agent_text
from app.ai.orchestration.agent_reply import localized_reply
from app.ai.orchestration.grounding import check_grounding
from app.ai.orchestration.guided_assistant import TEXT, message_language
from app.ai.orchestration.local_intent import is_recommendation_request
from app.ai.orchestration.provider import ModelCall, ModelProvider, ModelResponse, ProviderError
from app.ai.orchestration.recommendation_redirect import REDIRECT
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.agent_state import (
    AgentContinuationState,
    AgentResultReference,
    QuestionResumeResult,
)
from app.ai.schemas.tools import ToolStatus
from app.ai.tools.live_agent import AGENT_TOOL_SPECS, LiveAgentTools
from app.core.errors import ConflictError
from app.models.account import AccountModel
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.schemas.assistant_questions import AssistantQuestionAnswer

MAX_MODEL_CALLS = 6
MAX_TOOL_ATTEMPTS = 4
MAX_REPAIRS = 1
TURN_SECONDS = 45.0
MODEL_SECONDS = 15.0
SYSTEM = (Path(__file__).parent.parent / "prompts" / "agent.md").read_text()

# shortcut: keyword floor for ru/kk/en verdicts in small talk; grounding.py covers English only.
ACADEMIC_CLAIM = re.compile(
    r"\d|prerequisite|eligib|seat|registr|enrol|пререквизит|допуск|доступ|мест|запис|регистр|"
    r"зачисл|тіркел|алуға|рұқсат|орын",
    re.I,
)

# A free-text reply to a pending question ("any group is fine") can contain a keyword family
# without being a new request. Only text that names a course, asks a question or asks for
# something supersedes. It is matched on the raw message: the privacy filter drops "?" and verbs.
REQUEST_SIGNAL = re.compile(
    r"\?|\b(?:show|list|see|view|build|make|create|generate|check|find|what|can i|give|display|"
    r"look|verify|how many|are there|left)\b|"
    r"\bwhich\s+(?:sections?|courses?|seats?|groups?|conflicts?|classes)\s+"
    r"(?:have|has|are|is|do|does|can|left|available)\b|"
    r"(?<!\w)(?:покажи\w*|выведи\w*|собери|составь|построй|проверь\w*|проверить|проверим|"
    r"проверк\w*|посмотреть|увидеть|узнать|найди|какие|можно|могу|давай\w*|хочу|нужно|"
    r"сколько|есть\s+ли|список|осталось)(?!\w)|"
    r"(?<!\w)(?:көрсет\w*|құрастыр\w*|құр|тексер\w*|тап|қандай|қанша|бар\s+ма)(?!\w)",
    re.IGNORECASE,
)

COPY = {
    "en": {
        "recovery": "The assistant could not complete this request. Retry or use a manual tool.",
        "clarify": "Choose an option or clarify your answer to continue.",
        "cancelled": "Request cancelled. Your saved plan has not changed.",
        "help": TEXT["en"]["about"],
        "recommend": REDIRECT["en"],
        "limit": "This request reached the assistant's limit. Refine it or use a manual tool.",
        "unsupported": "Fixed meetings and hard time cutoffs are not supported. Time preferences "
        "rank alternatives; required free days are supported. Your saved plan has not changed.",
    },
    "ru": {
        "recovery": "Не удалось завершить запрос. Повторите его или выберите тул вручную.",
        "clarify": "Выберите вариант или уточните ответ, чтобы продолжить.",
        "cancelled": "Запрос отменён. Сохранённый план не изменился.",
        "help": TEXT["ru"]["about"],
        "recommend": REDIRECT["ru"],
        "limit": "Достигнут лимит запроса. Уточните его или выберите тул вручную.",
        "unsupported": "Фиксация занятий и жёсткие ограничения времени пока не поддерживаются. "
        "Время влияет на рейтинг вариантов; обязательные свободные дни поддерживаются. "
        "Сохранённый план не изменился.",
    },
    "kk": {
        "recovery": "Сұрауды аяқтау мүмкін болмады. Қайталаңыз немесе құралды таңдаңыз.",
        "clarify": "Жалғастыру үшін нұсқаны таңдаңыз немесе жауабыңызды нақтылаңыз.",
        "cancelled": "Сұрау тоқтатылды. Сақталған жоспар өзгермеді.",
        "help": TEXT["kk"]["about"],
        "recommend": REDIRECT["kk"],
        "limit": "Сұрау шегіне жетті. Нақтылаңыз немесе құралды таңдаңыз.",
        "unsupported": "Сабақтарды бекіту және уақыттың қатаң шектері әзірге қолдау таппайды. "
        "Уақыт нұсқаларды бағалайды; міндетті бос күндер қолдау табады. Жоспар өзгермеді.",
    },
}


@dataclass
class AgentOutcome:
    response: AssistantChatResponse
    state: AgentContinuationState
    schedule_result: Optional[AssistantChatResponse] = None


class NativeAgent:
    def __init__(self, assistant, provider: ModelProvider, *, clock=monotonic):
        self.assistant = assistant
        self.provider = provider
        self.clock = clock

    def run(self, request, **context):
        steps = self.run_steps(request, **context)
        while True:
            try:
                next(steps)
            except StopIteration as done:
                return done.value

    def run_steps(
        self,
        request: AssistantChatRequest,
        *,
        account: Optional[AccountModel],
        previous: Optional[AssistantChatResponse],
        state: Optional[AgentContinuationState],
        answer: Optional[AssistantQuestionAnswer],
        language: Optional[str],
        target_codes: list[str],
        turn_id: str,
        draft_revision: int,
        referenced_result: Optional[AssistantChatResponse],
    ) -> AgentOutcome:
        deadline = self.clock() + TURN_SECONDS
        lang = (
            message_language(request.message)
            or (state.language if state else None)
            or language
            or "en"
        )
        current = state.observed_draft_revision == draft_revision if state else False
        selected = state.selected_course_codes if current else request.course_codes
        refs = list(state.result_references) if state else []
        bridge = LiveAgentTools(
            self.assistant,
            account,
            request,
            lang,
            list(selected),
            referenced_result,
            bool(refs and refs[-1].draft_revision == draft_revision),
        )
        codes = [course.code for course in bridge.courses]
        safe = safe_agent_text(request.message, codes)
        task = state.sanitized_task_request if current and state.pending_question else safe
        continuation = AgentContinuationState(
            language=lang,
            goal=state.goal if current else None,
            selected_course_codes=selected,
            preferences=bridge.preferences,
            observed_draft_revision=draft_revision,
            sanitized_task_request=task,
            result_references=refs,
        )
        used: list[str] = []
        schedule_result = None

        def finish(response):
            continuation.preferences = bridge.preferences
            continuation.selected_course_codes = bridge.selected_codes
            if response.timetables is not None and response.preferences != bridge.preferences:
                response = AssistantChatResponse(
                    intent="unsupported",
                    status="insufficient_data",
                    reply=COPY[lang]["recovery"],
                    course_codes=bridge.selected_codes,
                )
            response = response.model_copy(
                update={
                    "preferences": bridge.preferences,
                    "tools_called": used,
                    "language": lang,
                    "reply": localized_reply(response, lang),
                }
            )
            return AgentOutcome(response, continuation, schedule_result)

        def notice(key):
            return finish(
                AssistantChatResponse(
                    intent="unsupported",
                    status="insufficient_data",
                    reply=COPY[lang][key],
                    course_codes=bridge.selected_codes,
                )
            )

        if (
            answer is None
            and referenced_result is None
            and not (state and (state.pending_question or state.goal))
            and is_recommendation_request(request.message)
        ):
            return notice("recommend")
        new_goal = self.assistant._offline_plan(safe).intent
        if new_goal != "unsupported" and not (
            REQUEST_SIGNAL.search(request.message) or self.assistant._course_codes(request.message)
        ):
            new_goal = "unsupported"
        cancelling = bool(
            re.search(
                r"\b(cancel|stop|отмена|отмени|отменить|стоп|передумал|передумала|тоқтат)\b", safe
            )
        ) and not re.search(r"\b(?:not|не)\s+(?:cancel|stop|отмени|отменить|стоп)\b", safe)
        if cancelling and new_goal == "unsupported":
            return notice("cancelled")
        if re.search(
            r"pin|fixed|replace only|только практик|зафикс|"
            r"жёстк.*(?:до|после)|hard.*(?:before|after)",
            request.message,
            re.I,
        ):
            return notice("unsupported")

        messages = []
        if state is not None and state.pending_question is not None:
            pending = state.pending_question
            superseded = answer is None and (
                cancelling
                or new_goal
                not in {
                    "unsupported",
                    state.goal,
                    "build_timetable",
                }
            )
            if not current and not superseded and answer is None:
                raise ConflictError(
                    "The plan changed after this question. Start a new request.",
                    details={"reason": "stale_question"},
                )
            if superseded:
                task = safe
                continuation.sanitized_task_request = task
                payload = {"outcome": "superseded"}
            else:
                accepted = self._answer(pending, answer, safe, bridge)
                if accepted is None:
                    continuation.phase = "waiting_for_answer"
                    continuation.pending_question = pending
                    visible = previous.model_copy(deep=True)
                    visible.reply = COPY[lang]["clarify"]
                    return finish(visible)
                payload = {"outcome": "answered", **accepted}
            messages.extend(
                [
                    {
                        "role": "user",
                        "content": state.sanitized_task_request or "Continue the current task.",
                    },
                    ModelResponse(
                        tool_name="ask_question",
                        tool_call_id=pending.call_id,
                        tool_arguments=pending.arguments.model_dump(mode="json"),
                    ).assistant_message(),
                    {
                        "role": "tool",
                        "tool_call_id": pending.call_id,
                        "content": QuestionResumeResult.model_validate(payload).model_dump_json(
                            exclude={"preferences": {"preferred_instructors"}},
                            exclude_none=True,
                        ),
                    },
                ]
            )
        messages.append(
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "request": safe,
                        "language": lang,
                        "task": task,
                        "selected_course_codes": bridge.selected_codes,
                        "read_target_course_codes": bridge.normalize_selection(target_codes)
                        if target_codes
                        else [],
                        "preferences": bridge.preferences.model_dump(
                            mode="json", exclude={"preferred_instructors"}
                        ),
                        "draft_revision": draft_revision,
                        "previous_timetable_available": bridge.schedule_is_current,
                        "previous_variant_count": len(referenced_result.timetables.timetables)
                        if bridge.schedule_is_current
                        and referenced_result
                        and referenced_result.timetables
                        else 0,
                    },
                    ensure_ascii=False,
                ),
            }
        )
        bridge.request = request.model_copy(update={"message": task})
        specs = [
            {
                "name": s.name,
                "description": s.description,
                "parameters": s.input_model.model_json_schema(),
            }
            for s in AGENT_TOOL_SPECS
        ]
        latest = None
        attempts, repairs = 0, 0
        fingerprints: set[str] = set()
        call_ids: set[str] = (
            {state.pending_question.call_id} if state and state.pending_question else set()
        )
        for _ in range(MAX_MODEL_CALLS):
            remaining = deadline - self.clock()
            if remaining <= 0:
                return notice("limit")
            yield "Thinking about your request."
            remaining = deadline - self.clock()
            if remaining <= 0:
                return notice("limit")
            try:
                model = self.provider.complete(
                    ModelCall(
                        system=SYSTEM,
                        messages=list(messages),
                        tools=specs,
                        timeout_seconds=min(MODEL_SECONDS, remaining),
                        max_output_tokens=1024,
                    )
                )
            except ProviderError:
                return finish(latest) if latest is not None else notice("recovery")
            if self.clock() >= deadline:
                return notice("limit")
            if not model.wants_tool:
                # Factual prose is owned by service DTOs; model text only reaches the UI as
                # small talk, before any tool ran and with no course or verdict in it.
                if latest is not None:
                    return finish(latest)
                text = (model.text or "").strip()
                if (
                    not used
                    and not (state and state.pending_question)
                    and 0 < len(text) <= 500
                    and check_grounding(text, []).grounded
                    and not ACADEMIC_CLAIM.search(text)
                ):
                    return finish(
                        AssistantChatResponse(
                            intent="unsupported",
                            status="ok",
                            reply=text,
                            course_codes=bridge.selected_codes,
                        )
                    )
                return notice("help")
            if attempts >= MAX_TOOL_ATTEMPTS:
                return notice("limit")
            attempts += 1
            if not model.tool_call_id or model.tool_call_id in call_ids:
                return notice("recovery")
            call_ids.add(model.tool_call_id)
            fingerprint = json.dumps(
                [
                    model.tool_name,
                    model.tool_arguments,
                    bridge.selected_codes,
                    bridge.preferences.model_dump(mode="json", exclude={"preferred_instructors"}),
                ],
                sort_keys=True,
            )
            if fingerprint in fingerprints:
                return notice("limit")
            fingerprints.add(fingerprint)
            yield "Checking registration information."
            if self.clock() >= deadline:
                return notice("limit")
            outcome = bridge.call(model.tool_name, model.tool_arguments, model.tool_call_id)
            used.append(model.tool_name)
            if self.clock() >= deadline:
                return notice("limit")
            if outcome.pending is not None:
                continuation.phase = "waiting_for_answer"
                continuation.pending_question = outcome.pending
                continuation.goal = (
                    "build_timetable"
                    if outcome.pending.arguments.stage == "preferences"
                    else continuation.goal
                )
                return finish(outcome.response)
            messages.extend(
                [
                    model.assistant_message(),
                    {
                        "role": "tool",
                        "tool_call_id": model.tool_call_id,
                        "content": outcome.result.model_dump_json(),
                    },
                ]
            )
            if outcome.result.status == ToolStatus.VALIDATION_ERROR:
                if repairs >= MAX_REPAIRS:
                    return notice("recovery")
                repairs += 1
                continue
            if outcome.result.status == ToolStatus.SYSTEM_ERROR:
                return notice("recovery")
            if outcome.response is not None:
                latest = outcome.response
                continuation.goal = latest.intent if latest.intent != "unsupported" else None
            if model.tool_name == "build_timetable" and latest and latest.timetables:
                schedule_result = latest.model_copy(deep=True)
                continuation.result_references = [
                    *refs[-3:],
                    AgentResultReference(
                        turn_id=turn_id,
                        draft_revision=draft_revision,
                    ),
                ]
            if outcome.result.status == ToolStatus.INSUFFICIENT_DATA:
                return finish(latest) if latest is not None else notice("recovery")
        return notice("limit")

    def _answer(self, pending, answer, safe, bridge):
        if answer and answer.question_id != pending.question.id:
            raise ConflictError(
                "This question is no longer active.", details={"reason": "stale_question"}
            )
        selected = list(answer.selected) if answer else []
        other = (
            safe_agent_text(answer.other or "", [c.code for c in bridge.courses])
            if answer
            else safe
        )
        if selected and other:
            return None
        if not selected and other:
            if re.search(
                r"\b(?:not\s+(?:required|mandatory|preferred)|"
                r"не\s+(?:обязательно|желательно)|міндетті\s+емес)\b",
                other,
            ):
                return None
            aliases = {
                "required": r"\b(required|mandatory|must|обязательно|"
                r"обязательное|обязательный|міндетті)\b",
                "preferred": r"\b(preferred|prefer|желательно|пожелание|қалау|қалаулы)\b",
                "none": r"\b(none|нет|no|без этого условия|жоқ)\b",
            }
            selected = [
                key
                for key, pattern in aliases.items()
                if key in pending.choices and re.search(pattern, other)
            ]
            if not selected:
                selected = [
                    key for key in pending.choices if key.casefold() in other.casefold().split()
                ]
            if not selected and pending.question.allow_other:
                if pending.question.stage == "courses":
                    targets = self.assistant._course_codes(other)
                    if not targets:
                        return None
                    bridge.selected_codes = bridge.normalize_selection(targets)
                    return {"course_codes": bridge.selected_codes}
                if pending.question.stage == "preferences":
                    delta = preference_delta(other)
                    if delta.model_dump(exclude_defaults=True):
                        bridge.merge_preferences(delta)
                        return {
                            "preferences": bridge.preferences.model_dump(
                                mode="json", exclude={"preferred_instructors"}
                            )
                        }
        if not selected and not pending.question.optional:
            return None
        if pending.question.mode == "single" and len(selected) > 1:
            return None
        if any(key not in pending.choices for key in selected):
            return None
        if "any" in selected and len(selected) > 1:
            return None
        codes = []
        goal = None
        for key in selected:
            choice = pending.choices[key]
            if choice.preferences is not None:
                bridge.merge_preferences(choice.preferences)
            codes.extend(choice.course_codes)
            goal = choice.goal or goal
        if codes:
            bridge.selected_codes = bridge.normalize_selection(codes)
        return {
            "selected": selected,
            "goal": goal,
            "course_codes": bridge.selected_codes,
            "preferences": bridge.preferences.model_dump(
                mode="json", exclude={"preferred_instructors"}
            ),
        }
