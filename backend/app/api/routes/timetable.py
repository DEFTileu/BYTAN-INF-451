"""Conflict detection and timetable construction endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.dependencies.services import get_timetable_service
from app.schemas.timetable import (
    BuildTimetableRequest,
    BuildTimetableResponse,
    ConflictCheckRequest,
    ConflictCheckResponse,
    ConflictRead,
)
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
    return ConflictCheckResponse(
        has_conflict=bool(conflicts),
        conflicts=[ConflictRead.from_domain(c) for c in conflicts],
    )


@router.post(
    "/build",
    response_model=BuildTimetableResponse,
    operation_id="build_timetable",
    summary="Build conflict-free timetables, ranked by preference",
)
def build_timetable(
    payload: BuildTimetableRequest,
    service: TimetableService = Depends(get_timetable_service),
) -> BuildTimetableResponse:
    preferences = payload.preferences.to_domain() if payload.preferences else None
    result = service.build(payload.course_codes, preferences, limit=payload.limit)
    return BuildTimetableResponse.from_domain(result)
