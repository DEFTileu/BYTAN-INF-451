"""Admin-only settings (BYTAN-77)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.dependencies.admin import get_admin_settings_service, require_admin
from app.schemas.admin import AdminSettingsRead, AdminSettingsUpdate
from app.schemas.common import ErrorResponse
from app.services.admin import AdminSettingsService, AdminSettingsView

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
    responses={
        401: {"model": ErrorResponse, "description": "No session (code: not_authenticated)."},
        403: {"model": ErrorResponse, "description": "Not an admin (code: admin_required)."},
    },
)


def _to_read(view: AdminSettingsView) -> AdminSettingsRead:
    return AdminSettingsRead.model_validate(view, from_attributes=True)


@router.get(
    "/settings",
    response_model=AdminSettingsRead,
    operation_id="get_admin_settings",
    summary="Read the SDU sign-in toggle and the deployment's env status",
)
def get_admin_settings(
    service: AdminSettingsService = Depends(get_admin_settings_service),
) -> AdminSettingsRead:
    return _to_read(service.read())


@router.put(
    "/settings",
    response_model=AdminSettingsRead,
    operation_id="update_admin_settings",
    summary="Open or close SDU sign-in for students",
)
def update_admin_settings(
    body: AdminSettingsUpdate,
    service: AdminSettingsService = Depends(get_admin_settings_service),
) -> AdminSettingsRead:
    return _to_read(service.set_sdu_sign_in_open(body.sdu_sign_in_open))
