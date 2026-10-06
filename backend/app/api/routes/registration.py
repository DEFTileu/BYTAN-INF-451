"""Read-only algorithm access, usable without a model or live SDU credentials."""

from fastapi import APIRouter, Depends

from app.ai.schemas.tools import ToolResult
from app.ai.tools.registry import TOOL_SPECS, ToolRegistry
from app.api.dependencies.registration import (
    get_registration_context_service,
    get_registration_tools,
)
from app.schemas.registration import (
    RegistrationContextRead,
    RegistrationToolRequest,
    RegistrationToolSpecRead,
)
from app.services.registration import RegistrationContextService

router = APIRouter(prefix="/registration", tags=["registration"])


@router.get(
    "/context",
    response_model=RegistrationContextRead,
    operation_id="get_registration_context",
    summary="Read the current student's registration context and missing data",
)
def get_registration_context(
    service: RegistrationContextService = Depends(get_registration_context_service),
) -> RegistrationContextRead:
    return service.read()


@router.get(
    "/tools",
    response_model=list[RegistrationToolSpecRead],
    operation_id="list_registration_tools",
    summary="List deterministic tools and their input/output schemas",
)
def list_registration_tools() -> list[RegistrationToolSpecRead]:
    return [
        RegistrationToolSpecRead(
            name=spec.name,
            description=spec.description,
            parameters=spec.parameters,
            result_schema=spec.output_model.model_json_schema(),
        )
        for spec in TOOL_SPECS
    ]


@router.post(
    "/tools",
    response_model=ToolResult,
    operation_id="call_registration_tool",
    summary="Run a deterministic registration tool for the current student",
)
def call_registration_tool(
    payload: RegistrationToolRequest, service: ToolRegistry = Depends(get_registration_tools)
) -> ToolResult:
    return service.call(payload.name, **payload.arguments)
