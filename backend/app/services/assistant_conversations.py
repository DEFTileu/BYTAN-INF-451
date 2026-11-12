"""Owned history and compact context, without forwarding private dialogue to a model."""

import json
import logging
from dataclasses import dataclass, replace
from typing import Callable, Iterator, Optional

from app.ai.orchestration.guided_assistant import message_language
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.agent_state import (
    AgentContinuationState,
    decode_turn_result,
    encode_turn_result,
)
from app.ai.schemas.conversation import ConversationState, StoredPreferences
from app.core.errors import BytanError, ConflictError, ValidationError
from app.core.stream_diagnostics import record_unexpected_failure
from app.domain.models import Preferences
from app.models.account import AccountModel
from app.models.assistant_conversation import AssistantTurnModel
from app.repositories.assistant_conversations import AssistantConversationRepository, expired
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantStreamEvent,
    AssistantToolName,
)
from app.schemas.assistant_conversations import (
    AssistantConversationCreate,
    AssistantConversationList,
    AssistantConversationRead,
    AssistantConversationSummary,
    AssistantConversationUpdate,
    AssistantTurnRead,
    AssistantTurnRequest,
)
from app.schemas.assistant_questions import AssistantQuestionAnswer
from app.schemas.common import ErrorDetail
from app.schemas.timetable import PreferencesRequest
from app.services.assistant import AssistantService

logger = logging.getLogger(__name__)


@dataclass
class PreparedTurn:
    turn: AssistantTurnModel
    claim: Optional[str]
    request: AssistantChatRequest
    context: dict
    target_codes: list[str]
    previous: Optional[AssistantChatResponse] = None
    answer: Optional[AssistantQuestionAnswer] = None
    start: bool = False
    navigation: Optional[str] = None
    language: Optional[str] = None
    tool: Optional[AssistantToolName] = None
    agent_state: Optional[AgentContinuationState] = None
    referenced_result: Optional[AssistantChatResponse] = None


INPUT_PREFIX = "\x1eBYTAN:"


def stored_input(payload: AssistantTurnRequest) -> str:
    if payload.action == "message" and payload.answer is None and payload.language is None:
        return payload.message
    # Older saved turns omitted tool; keep their retry identity byte-for-byte compatible.
    return INPUT_PREFIX + json.dumps(
        payload.model_dump(
            mode="json",
            exclude={"request_id", "revision"} | ({"tool"} if payload.tool is None else set()),
        ),
        sort_keys=True,
        ensure_ascii=False,
    )


def visible_input(dto: AssistantTurnRead) -> AssistantTurnRead:
    if dto.message.startswith(INPUT_PREFIX):
        stored = json.loads(dto.message[len(INPUT_PREFIX) :])
        dto.action = stored["action"]
        dto.tool = stored.get("tool")
        dto.answer = (
            AssistantQuestionAnswer.model_validate(stored["answer"])
            if stored.get("answer")
            else None
        )
        dto.message = stored["message"]
    return dto


class AssistantConversationService:
    def __init__(
        self,
        repository: AssistantConversationRepository,
        drafts: AssistantDraftRepository,
        saved_preferences: Optional[Callable[[], Optional[Preferences]]] = None,
    ):
        self.repository = repository
        self.drafts = drafts
        self.saved_preferences = saved_preferences

    @staticmethod
    def summary(row) -> AssistantConversationSummary:
        return AssistantConversationSummary.model_validate(row, from_attributes=True)

    def list(self, offset: int, limit: int) -> AssistantConversationList:
        rows = self.repository.list(offset, limit)
        return AssistantConversationList(
            items=[self.summary(row) for row in rows[:limit]],
            next_offset=offset + limit if len(rows) > limit else None,
        )

    def create(self, payload: AssistantConversationCreate) -> AssistantConversationSummary:
        draft = self.drafts.get(payload.draft_id)
        return self.summary(self.repository.create(draft.id, draft.title))

    def read(
        self, conversation_id: str, before: Optional[int], limit: int
    ) -> AssistantConversationRead:
        row = self.repository.get(conversation_id)
        rows = self.repository.turns(row.id, before, limit)
        turns = []
        for turn in reversed(rows[:limit]):
            fields = {
                name: getattr(turn, name)
                for name in (
                    "id",
                    "request_id",
                    "sequence",
                    "message",
                    "status",
                    "error",
                    "draft_revision",
                    "created_at",
                )
            }
            fields["result"] = decode_turn_result(turn.result).response
            turns.append(visible_input(AssistantTurnRead.model_validate(fields)))
        for dto, turn in zip(turns, reversed(rows[:limit])):
            if expired(turn):
                dto.status = "interrupted"
        return AssistantConversationRead(
            **self.summary(row).model_dump(),
            turns=turns,
            next_before=turns[0].sequence if len(rows) > limit else None,
        )

    def delete(self, conversation_id: str) -> None:
        self.repository.delete(conversation_id)

    def update(
        self, conversation_id: str, payload: AssistantConversationUpdate
    ) -> AssistantConversationSummary:
        return self.summary(
            self.repository.update(conversation_id, payload.revision, payload.title)
        )

    def prepare(self, conversation_id: str, payload: AssistantTurnRequest) -> PreparedTurn:
        conversation = self.repository.get(conversation_id)
        draft = self.drafts.get(conversation.draft_id)
        observed_draft_revision = draft.revision
        previous = None
        agent_state = None
        encoded = stored_input(payload)

        def validate_current_context():
            nonlocal previous, agent_state
            current_draft = self.drafts.get(conversation.draft_id)
            if current_draft.revision != observed_draft_revision:
                raise ConflictError("The plan changed while preparing this request. Reload it.")
            previous_data = self.repository.latest_result(conversation_id)
            decoded = decode_turn_result(previous_data)
            previous, agent_state = decoded.response, decoded.agent_state
            if payload.action == "start" and previous is not None:
                raise ConflictError("This chat has already started. Reload its history.")
            self.validate_answer(payload.answer, previous)
            if payload.answer is not None and previous.question.purpose == "clarification":
                if decoded.continuation_unavailable or agent_state is None:
                    raise ConflictError(
                        "This clarification cannot be resumed. Send a new request or use a tool.",
                        details={"reason": "continuation_unavailable"},
                    )
                if agent_state.observed_draft_revision != draft.revision:
                    raise ConflictError(
                        "The plan changed after this question. Start a new request.",
                        details={"reason": "stale_question"},
                    )
                pending = agent_state.pending_question
                if pending is None or pending.question.id != payload.answer.question_id:
                    raise ConflictError(
                        "This question is no longer active. Reload the chat.",
                        details={"reason": "stale_question"},
                    )

        turn, claim = self.repository.begin(
            conversation_id,
            payload.model_copy(update={"message": encoded}),
            observed_draft_revision,
            validate_current_context,
        )
        conversation = self.repository.get(conversation_id)
        carried = (
            conversation.preferences
            if conversation.context_draft_preferences == draft.preferences
            else draft.preferences
        )
        base = PreferencesRequest.model_validate(carried).to_domain()
        if (
            not conversation.preferences
            and base == Preferences()
            and self.saved_preferences is not None
        ):
            # Only a chat that has not yet stored preferences starts from the account's saved
            # profile, so choosing "no preferences" later is not undone. What the chat says wins,
            # and the profile never carries a hard day-off, which is a per-request constraint.
            saved = self.saved_preferences()
            if saved is not None:
                base = replace(saved, required_free_days=())
        state = ConversationState(
            conversation_id=conversation.id,
            preferences=StoredPreferences.from_domain(base),
        ).apply(preference_delta(payload.message))
        preferences = PreferencesRequest.model_validate(state.preferences.model_dump())
        request = AssistantChatRequest(
            message=payload.message
            or (payload.answer.other or "" if payload.answer else "")
            or " ",
            course_codes=draft.course_codes,
            section_ids=draft.section_ids,
            preferences=preferences,
        )
        explicit_codes = AssistantService._course_codes(payload.message)
        # Schedule requests use the current owned plan; reference follow-ups use the last
        # explicit course target. Neither a catalogue listing nor a transcript becomes a target.
        referenced_result = None
        if agent_state is not None and agent_state.result_references:
            reference = agent_state.result_references[-1]
            referenced = decode_turn_result(
                self.repository.result_for_turn(conversation_id, reference.turn_id)
            )
            referenced_result = referenced.schedule_result or referenced.response
        return PreparedTurn(
            turn=turn,
            claim=claim,
            request=request,
            target_codes=conversation.target_codes or draft.course_codes,
            previous=previous,
            answer=payload.answer,
            start=payload.action == "start",
            navigation=payload.action if payload.action.startswith("change_") else None,
            language=payload.language,
            tool=payload.tool,
            agent_state=agent_state,
            referenced_result=referenced_result,
            context={
                "preferences": preferences.model_dump(mode="json"),
                "context_draft_preferences": draft.preferences,
                "target_codes": explicit_codes or conversation.target_codes,
            },
        )

    @staticmethod
    def validate_answer(answer, previous):
        if answer is None:
            return
        question = previous.question if previous else None
        if question is None or answer.question_id != question.id:
            raise ConflictError(
                "This question has changed. Reload the chat before answering.",
                details={"reason": "stale_question"},
            )
        options = {option.id: option for option in question.options}
        if any(value not in options or options[value].disabled_reason for value in answer.selected):
            raise ValidationError("Choose an enabled option from this question.")
        if question.mode == "single" and len(answer.selected) > 1:
            raise ValidationError("This question accepts one option.")
        if answer.other and not question.allow_other:
            raise ValidationError("This question does not accept a custom answer.")
        if not question.optional and not answer.selected and not (answer.other or "").strip():
            raise ValidationError("Answer this question before continuing.")
        if (
            question.stage == "preferences"
            and question.purpose == "guided"
            and "any" in answer.selected
            and (len(answer.selected) > 1 or (answer.other or "").strip())
        ):
            raise ValidationError("Choose no preferences on its own, or select your preferences.")

    @staticmethod
    def _agent_progress(steps, encode):
        try:
            while True:
                try:
                    message = next(steps)
                except StopIteration as done:
                    return done.value
                yield encode(AssistantStreamEvent(event="status", message=message))
        finally:
            steps.close()

    def stream(
        self,
        prepared: PreparedTurn,
        assistant: AssistantService,
        account: AccountModel,
        *,
        cancelled=None,
    ) -> Iterator[str]:
        def encode(event: AssistantStreamEvent) -> str:
            return f"event: {event.event}\ndata: {event.model_dump_json(exclude_none=True)}\n\n"

        turn, claim = prepared.turn, prepared.claim
        if claim is None:
            yield encode(
                AssistantStreamEvent(
                    event="result", result=decode_turn_result(turn.result).response
                )
            )
            return
        finalized = False
        try:
            yield encode(
                AssistantStreamEvent(
                    event="status", message="Message saved. Checking your registration data."
                )
            )
            try:
                agent_state = None
                schedule_result = None
                native_answer = (
                    prepared.answer is not None
                    and prepared.previous is not None
                    and prepared.previous.question is not None
                    and prepared.previous.question.purpose == "clarification"
                )
                use_agent = (
                    getattr(assistant, "agent_provider", None) is not None
                    and not prepared.start
                    and prepared.navigation is None
                    and prepared.tool is None
                    and (prepared.answer is None or native_answer)
                )
                if use_agent:
                    agent_method = getattr(assistant, "agent_chat_steps", None)
                    if agent_method is None:
                        agent_method = assistant.agent_chat
                    outcome_or_steps = agent_method(
                        prepared.request,
                        account=account,
                        previous=prepared.previous,
                        state=prepared.agent_state,
                        answer=prepared.answer,
                        language=prepared.language,
                        target_codes=prepared.target_codes,
                        turn_id=turn.id,
                        draft_revision=turn.draft_revision,
                        referenced_result=prepared.referenced_result,
                    )
                    if hasattr(outcome_or_steps, "__next__"):
                        outcome = yield from self._agent_progress(outcome_or_steps, encode)
                    else:
                        outcome = outcome_or_steps
                    result, agent_state = outcome.response, outcome.state
                    schedule_result = getattr(outcome, "schedule_result", None)
                elif native_answer:
                    raise ConflictError(
                        "The assistant cannot resume this clarification right now. Retry later.",
                        details={"reason": "continuation_unavailable"},
                    )
                elif hasattr(assistant, "guided_chat"):
                    result = assistant.guided_chat(
                        prepared.request,
                        account=account,
                        target_codes=prepared.target_codes,
                        previous=prepared.previous,
                        answer=prepared.answer,
                        start=prepared.start,
                        navigation=prepared.navigation,
                        language=prepared.language,
                        tool=prepared.tool,
                    )
                else:
                    result = assistant.chat(
                        prepared.request, account=account, target_codes=prepared.target_codes
                    )
            except BytanError as error:
                event = AssistantStreamEvent(
                    event="error",
                    error=ErrorDetail(code=error.code, message=error.message),
                    http_status=error.status_code,
                )
            except Exception as error:
                correlation_id = record_unexpected_failure(logger, "persistent_stream", error)
                event = AssistantStreamEvent(
                    event="error",
                    error=ErrorDetail(
                        code="internal_error",
                        message="The assistant could not complete this request.",
                        details={"correlation_id": correlation_id},
                    ),
                    http_status=500,
                )
            else:
                if cancelled is not None and cancelled.is_set():
                    return
                if result.language is None:
                    result = result.model_copy(
                        update={
                            "language": (result.flow.language if result.flow else None)
                            or message_language(prepared.request.message)
                            or prepared.language
                            or (prepared.previous.language if prepared.previous else None)
                        }
                    )
                context = prepared.context
                if result.preferences is not None:
                    context = {**context, "preferences": result.preferences.model_dump(mode="json")}
                if (
                    agent_state is not None
                    and prepared.answer is not None
                    and prepared.previous is not None
                    and prepared.previous.question is not None
                    and prepared.previous.question.stage == "courses"
                ):
                    context = {**context, "target_codes": agent_state.selected_course_codes}
                explicit_codes = AssistantService._course_codes(prepared.request.message)
                if explicit_codes:
                    context = {
                        **context,
                        "target_codes": [
                            code
                            for code in result.course_codes
                            if code.upper().replace(" ", "") in explicit_codes
                        ],
                    }
                elif (
                    prepared.answer is not None
                    and prepared.previous is not None
                    and prepared.previous.question is not None
                    and prepared.previous.question.stage == "courses"
                    and result.flow is not None
                    and result.flow.stage != "courses"
                ):
                    context = {**context, "target_codes": result.flow.selected_course_codes}
                accepted = self.repository.finish(
                    turn,
                    claim,
                    result=encode_turn_result(result, agent_state, schedule_result),
                    context=context,
                )
                finalized = True
                if not accepted:
                    yield encode(
                        AssistantStreamEvent(
                            event="error",
                            error=ErrorDetail(
                                code="conflict",
                                message="This processing attempt expired. Reload the chat.",
                            ),
                            http_status=409,
                        )
                    )
                    return
                yield encode(AssistantStreamEvent(event="result", result=result))
                return
            if cancelled is not None and cancelled.is_set():
                return
            self.repository.finish(
                turn, claim, error=event.error.model_dump(), http_status=event.http_status
            )
            finalized = True
            yield encode(event)
        finally:
            if not finalized:
                self.repository.finish(turn, claim, interrupted=True)
