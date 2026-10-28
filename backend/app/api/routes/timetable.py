"""Conflict detection and timetable construction endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends

from app.api.dependencies.accounts import get_account_settings_service
from app.api.dependencies.auth import get_optional_account
from app.api.dependencies.services import get_timetable_service
from app.models.account import AccountModel
from app.schemas.common import ErrorResponse
from app.schemas.timetable import (
    BuildTimetableRequest,
    BuildTimetableResponse,
    ConflictCheckRequest,
    ConflictCheckResponse,
    ConflictRead,
    SectionAlternativesRead,
)
from app.services.account import AccountSettingsService
from app.services.timetable import TimetableService

router = APIRouter(prefix="/timetable", tags=["timetable"])


@router.post(
    "/conflicts",
    response_model=ConflictCheckResponse,
    operation_id="detect_conflicts",
    summary="Find overlapping sections in a selection",
)
def detect_conflicts(
    payload: ConflictCheckRequest,
    service: TimetableService = Depends(get_timetable_service),
) -> ConflictCheckResponse:
    conflicts = service.detect_conflicts(payload.section_ids)
    alternatives = service.suggest_alternatives(payload.section_ids) if conflicts else ()
    seats_fetched_at = service.seats_fetched_at() if alternatives else {}
    return ConflictCheckResponse(
        has_conflict=bool(conflicts),
        conflicts=[ConflictRead.from_domain(c) for c in conflicts],
        alternatives=[
            SectionAlternativesRead.from_domain(a, seats_fetched_at) for a in alternatives
        ],
    )


@router.post(
    "/build",
    response_model=BuildTimetableResponse,
    operation_id="build_timetable",
    summary="Build conflict-free timetables, ranked by preference",
    responses={
        503: {
            "model": ErrorResponse,
            "description": "A candidate section has no meeting times or no reported capacity, "
            "so the search cannot be verified (code: data_unavailable).",
        },
    },
)
def build_timetable(
    payload: BuildTimetableRequest,
    service: TimetableService = Depends(get_timetable_service),
    account: Optional[AccountModel] = Depends(get_optional_account),
    settings: AccountSettingsService = Depends(get_account_settings_service),
) -> BuildTimetableResponse:
    """Preferences in the body win; otherwise a signed-in student's saved profile is used."""

    if payload.preferences:
        preferences = payload.preferences.to_domain()
    else:
        preferences = settings.get_preferences(account) if account else None
    result = service.build(payload.course_codes, preferences, limit=payload.limit)
    return BuildTimetableResponse.from_domain(
        result,
        section_combinations_verified=service.section_combinations_verified,
        seats_fetched_at=service.seats_fetched_at(),
    )
