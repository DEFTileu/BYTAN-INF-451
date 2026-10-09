"""Authenticated durable chats; history reads do not call SDU or the model."""

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import StreamingResponse

from app.api.dependencies.assistant_conversations import get_assistant_conversation_service
from app.api.dependencies.auth import get_current_account
from app.api.dependencies.services import get_assistant_service
from app.models.account import AccountModel
from app.schemas.assistant import AssistantStreamEvent
from app.schemas.assistant_conversations import (
    AssistantConversationCreate,
    AssistantConversationList,
    AssistantConversationRead,
    AssistantConversationSummary,
    AssistantConversationUpdate,
    AssistantTurnRequest,
)
from app.services.assistant import AssistantService
from app.services.assistant_conversations import AssistantConversationService

router = APIRouter(prefix="/assistant/conversations", tags=["assistant"])


@router.get(
    "", response_model=AssistantConversationList, operation_id="list_assistant_conversations"
)
def list_assistant_conversations(
    offset: int = Query(default=0, ge=0, le=100000),
    limit: int = Query(default=50, ge=1, le=100),
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> AssistantConversationList:
    return service.list(offset, limit)


@router.get(
    "/deleted",
    response_model=AssistantConversationList,
    operation_id="list_deleted_assistant_conversations",
    summary="List owned deleted chats available for restoration",
)
def list_deleted_assistant_conversations(
    offset: int = Query(default=0, ge=0, le=100000),
    limit: int = Query(default=50, ge=1, le=100),
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> AssistantConversationList:
    return service.list_deleted(offset, limit)


@router.post(
    "",
    response_model=AssistantConversationSummary,
    status_code=201,
    operation_id="create_assistant_conversation",
)
def create_assistant_conversation(
    payload: AssistantConversationCreate,
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> AssistantConversationSummary:
    return service.create(payload)


@router.get(
    "/{conversation_id}",
    response_model=AssistantConversationRead,
    operation_id="get_assistant_conversation",
)
def get_assistant_conversation(
    conversation_id: str,
    before: Optional[int] = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> AssistantConversationRead:
    return service.read(conversation_id, before, limit)


@router.patch(
    "/{conversation_id}",
    response_model=AssistantConversationSummary,
    operation_id="update_assistant_conversation",
    summary="Rename an owned chat",
)
def update_assistant_conversation(
    conversation_id: str,
    payload: AssistantConversationUpdate,
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> AssistantConversationSummary:
    return service.update(conversation_id, payload)


@router.delete(
    "/{conversation_id}",
    status_code=204,
    operation_id="delete_assistant_conversation",
    summary="Permanently delete an owned chat and its turns, preserving its plan",
)
def delete_assistant_conversation(
    conversation_id: str,
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> Response:
    service.delete(conversation_id)
    return Response(status_code=204)


@router.post(
    "/{conversation_id}/restore",
    response_model=AssistantConversationSummary,
    operation_id="restore_assistant_conversation",
    summary="Restore an owned deleted chat with its preserved history",
)
def restore_assistant_conversation(
    conversation_id: str,
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
) -> AssistantConversationSummary:
    return service.restore(conversation_id)


@router.post(
    "/{conversation_id}/turns/stream",
    response_class=StreamingResponse,
    response_model=AssistantStreamEvent,
    operation_id="stream_assistant_turn",
    responses={
        200: {
            "content": {
                "text/event-stream": {
                    "schema": {"$ref": "#/components/schemas/AssistantStreamEvent"}
                }
            }
        }
    },
)
def stream_assistant_turn(
    conversation_id: str,
    payload: AssistantTurnRequest,
    service: AssistantConversationService = Depends(get_assistant_conversation_service),
    assistant: AssistantService = Depends(get_assistant_service),
    account: AccountModel = Depends(get_current_account),
) -> StreamingResponse:
    prepared = service.prepare(conversation_id, payload)
    return StreamingResponse(
        service.stream(prepared, assistant, account),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
