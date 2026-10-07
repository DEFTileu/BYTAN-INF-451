"""Saved assistant plan endpoints; no upstream registration writes."""

from fastapi import APIRouter, Depends

from app.api.dependencies.assistant_drafts import get_assistant_draft_service
from app.schemas.assistant_drafts import (
    AssistantDraftBuildRequest,
    AssistantDraftBuildResponse,
    AssistantDraftCreate,
    AssistantDraftList,
    AssistantDraftRead,
    AssistantDraftUpdate,
)
from app.services.assistant_drafts import AssistantDraftService

router = APIRouter(prefix="/assistant/drafts", tags=["assistant"])


@router.get("", response_model=AssistantDraftList, operation_id="list_assistant_drafts")
def list_assistant_drafts(
    service: AssistantDraftService = Depends(get_assistant_draft_service),
) -> AssistantDraftList:
    return service.list()


@router.post(
    "", response_model=AssistantDraftRead, status_code=201, operation_id="create_assistant_draft"
)
def create_assistant_draft(
    payload: AssistantDraftCreate,
    service: AssistantDraftService = Depends(get_assistant_draft_service),
) -> AssistantDraftRead:
    return service.create(payload)


@router.get("/{draft_id}", response_model=AssistantDraftRead, operation_id="get_assistant_draft")
def get_assistant_draft(
    draft_id: str, service: AssistantDraftService = Depends(get_assistant_draft_service)
) -> AssistantDraftRead:
    return service.read(draft_id)


@router.patch(
    "/{draft_id}", response_model=AssistantDraftRead, operation_id="update_assistant_draft"
)
def update_assistant_draft(
    draft_id: str,
    payload: AssistantDraftUpdate,
    service: AssistantDraftService = Depends(get_assistant_draft_service),
) -> AssistantDraftRead:
    return service.update(draft_id, payload)


@router.post(
    "/{draft_id}/check", response_model=AssistantDraftRead, operation_id="check_assistant_draft"
)
def check_assistant_draft(
    draft_id: str, service: AssistantDraftService = Depends(get_assistant_draft_service)
) -> AssistantDraftRead:
    return service.check(draft_id)


@router.post(
    "/{draft_id}/build",
    response_model=AssistantDraftBuildResponse,
    operation_id="build_assistant_draft",
)
def build_assistant_draft(
    draft_id: str,
    payload: AssistantDraftBuildRequest,
    service: AssistantDraftService = Depends(get_assistant_draft_service),
) -> AssistantDraftBuildResponse:
    return service.build(draft_id, payload)
