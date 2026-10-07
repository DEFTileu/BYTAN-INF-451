"""Conversational entry point for deterministic registration services."""

from typing import Optional

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.api.dependencies.auth import get_optional_account
from app.api.dependencies.services import get_assistant_service
from app.models.account import AccountModel
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse, AssistantStreamEvent
from app.services.assistant import AssistantService

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.post("/chat", response_model=AssistantChatResponse, operation_id="chat_with_assistant")
def chat_with_assistant(
    payload: AssistantChatRequest,
    account: Optional[AccountModel] = Depends(get_optional_account),
    service: AssistantService = Depends(get_assistant_service),
) -> AssistantChatResponse:
    return service.chat(payload, account=account)


@router.post(
    "/chat/stream",
    operation_id="stream_assistant_chat",
    response_class=StreamingResponse,
    response_model=AssistantStreamEvent,
    responses={
        200: {
            "content": {
                "text/event-stream": {
                    "schema": {"$ref": "#/components/schemas/AssistantStreamEvent"}
                }
            }
        }
    },
    summary="Stream assistant progress and a grounded final result",
)
def stream_assistant_chat(
    payload: AssistantChatRequest,
    account: Optional[AccountModel] = Depends(get_optional_account),
    service: AssistantService = Depends(get_assistant_service),
) -> StreamingResponse:
    return StreamingResponse(
        service.stream(payload, account=account),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
