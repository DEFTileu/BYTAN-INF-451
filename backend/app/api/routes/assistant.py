"""Conversational entry point for deterministic registration services."""

from typing import Optional

from fastapi import APIRouter, Depends

from app.api.dependencies.auth import get_optional_account
from app.api.dependencies.services import get_assistant_service
from app.models.account import AccountModel
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.services.assistant import AssistantService

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.post("/chat", response_model=AssistantChatResponse, operation_id="chat_with_assistant")
def chat_with_assistant(
    payload: AssistantChatRequest,
    account: Optional[AccountModel] = Depends(get_optional_account),
    service: AssistantService = Depends(get_assistant_service),
) -> AssistantChatResponse:
    return service.chat(payload, account=account)
