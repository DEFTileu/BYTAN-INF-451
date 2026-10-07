"""Owned history and compact context, without forwarding private dialogue to a model."""

from dataclasses import dataclass
from typing import Iterator, Optional

from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.conversation import ConversationState, StoredPreferences
from app.core.errors import BytanError
from app.models.account import AccountModel
from app.models.assistant_conversation import AssistantTurnModel
from app.repositories.assistant_conversations import AssistantConversationRepository, expired
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.schemas.assistant import AssistantChatRequest, AssistantStreamEvent
from app.schemas.assistant_conversations import (
    AssistantConversationCreate,
    AssistantConversationList,
    AssistantConversationRead,
    AssistantConversationSummary,
    AssistantTurnRead,
    AssistantTurnRequest,
)
from app.schemas.common import ErrorDetail
from app.schemas.timetable import PreferencesRequest
from app.services.assistant import AssistantService


@dataclass
class PreparedTurn:
    turn: AssistantTurnModel
    claim: Optional[str]
    request: AssistantChatRequest
    context: dict
    target_codes: list[str]


class AssistantConversationService:
    def __init__(
        self, repository: AssistantConversationRepository, drafts: AssistantDraftRepository
    ):
        self.repository = repository
        self.drafts = drafts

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
        turns = [
            AssistantTurnRead.model_validate(turn, from_attributes=True)
            for turn in reversed(rows[:limit])
        ]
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

    def prepare(self, conversation_id: str, payload: AssistantTurnRequest) -> PreparedTurn:
        conversation = self.repository.get(conversation_id)
        draft = self.drafts.get(conversation.draft_id)
        turn, claim = self.repository.begin(conversation_id, payload, draft.revision)
        conversation = self.repository.get(conversation_id)
        base = PreferencesRequest.model_validate(
            conversation.preferences
            if conversation.context_draft_preferences == draft.preferences
            else draft.preferences
        )
        state = ConversationState(
            conversation_id=conversation.id,
            preferences=StoredPreferences.from_domain(base.to_domain()),
        ).apply(preference_delta(payload.message))
        preferences = PreferencesRequest.model_validate(state.preferences.model_dump())
        request = AssistantChatRequest(
            message=payload.message,
            course_codes=draft.course_codes,
            section_ids=draft.section_ids,
            preferences=preferences,
        )
        explicit_codes = AssistantService._course_codes(payload.message)
        # Schedule requests use the current owned plan; reference follow-ups use the last
        # explicit course target. Neither a catalogue listing nor a transcript becomes a target.
        return PreparedTurn(
            turn=turn,
            claim=claim,
            request=request,
            target_codes=conversation.target_codes or draft.course_codes,
            context={
                "preferences": preferences.model_dump(mode="json"),
                "context_draft_preferences": draft.preferences,
                "target_codes": explicit_codes or conversation.target_codes,
            },
        )

    def stream(
        self, prepared: PreparedTurn, assistant: AssistantService, account: AccountModel
    ) -> Iterator[str]:
        def encode(event: AssistantStreamEvent) -> str:
            return f"event: {event.event}\ndata: {event.model_dump_json(exclude_none=True)}\n\n"

        turn, claim = prepared.turn, prepared.claim
        if claim is None:
            yield encode(AssistantStreamEvent(event="result", result=turn.result))
            return
        finalized = False
        try:
            yield encode(
                AssistantStreamEvent(
                    event="status", message="Message saved. Checking your registration data."
                )
            )
            try:
                result = assistant.chat(
                    prepared.request, account=account, target_codes=prepared.target_codes
                )
            except BytanError as error:
                event = AssistantStreamEvent(
                    event="error",
                    error=ErrorDetail(code=error.code, message=error.message),
                    http_status=error.status_code,
                )
            except Exception:
                event = AssistantStreamEvent(
                    event="error",
                    error=ErrorDetail(
                        code="internal_error",
                        message="The assistant could not complete this request.",
                    ),
                    http_status=500,
                )
            else:
                context = prepared.context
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
                finalized = self.repository.finish(
                    turn, claim, result=result.model_dump(mode="json"), context=context
                )
                if not finalized:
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
            finalized = self.repository.finish(
                turn, claim, error=event.error.model_dump(), http_status=event.http_status
            )
            yield encode(event)
        finally:
            if not finalized:
                self.repository.finish(turn, claim, interrupted=True)
