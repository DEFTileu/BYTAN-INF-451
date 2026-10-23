"""Course catalog endpoints."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.services import get_catalog_service
from app.domain.models import SectionKind, Weekday
from app.schemas.catalog import (
    CourseDetailRead,
    CourseListItemRead,
    CourseListResponse,
    CourseRead,
    SectionRead,
    SectionSnapshotRead,
)
from app.services.catalog import CatalogService

router = APIRouter(prefix="/courses", tags=["catalog"])


@router.get(
    "",
    response_model=CourseListResponse,
    operation_id="list_courses",
    summary="List courses offered this semester, each with its sections",
)
def list_courses(
    department: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None, description="Matches course code or title."),
    credits: Optional[int] = Query(default=None, ge=0, description="Filter by credit value."),
    weekday: Optional[Weekday] = Query(
        default=None, description="Filter by weekday of course sections (monday–saturday)."
    ),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service: CatalogService = Depends(get_catalog_service),
) -> CourseListResponse:
    courses, total = service.list_courses(
        department=department,
        search=search,
        credits=credits,
        weekday=weekday,
        limit=limit,
        offset=offset,
    )
    sections = service.sections_by_course(c.code for c in courses)
    seen = service.seats_fetched_at()
    return CourseListResponse(
        items=[
            CourseListItemRead(
                **CourseRead.from_domain(c).model_dump(),
                sections=[
                    SectionRead.from_domain(s, seen.get(s.course_code)) for s in sections[c.code]
                ],
            )
            for c in courses
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{code}",
    response_model=CourseDetailRead,
    operation_id="get_course",
    summary="Get one course with its sections and prerequisites",
)
def get_course(
    code: str,
    service: CatalogService = Depends(get_catalog_service),
) -> CourseDetailRead:
    course = service.get_course(code)
    catalog = service.catalog_for([code])
    rule = catalog.rule(code)
    sections = service.sections_for(code)
    seen = service.seats_fetched_at()
    base = CourseRead.from_domain(course)
    return CourseDetailRead(
        **base.model_dump(),
        sections=[SectionRead.from_domain(s, seen.get(s.course_code)) for s in sections],
        requires=list(rule.requires) if catalog.prerequisites_known else None,
        corequires=list(rule.corequires) if catalog.prerequisites_known else None,
        prerequisites_known=catalog.prerequisites_known,
    )


@router.get(
    "/{code}/sections",
    response_model=List[SectionRead],
    operation_id="list_course_sections",
    summary="List the lecture, practice and lab sections of one course",
)
def list_course_sections(
    code: str,
    kind: Optional[SectionKind] = Query(
        default=None, description='"N" lecture, "P" practice, or "L" lab.'
    ),
    service: CatalogService = Depends(get_catalog_service),
) -> List[SectionRead]:
    sections = service.sections_for(code, kind)
    seen = service.seats_fetched_at()
    return [SectionRead.from_domain(s, seen.get(s.course_code)) for s in sections]


@router.post(
    "/{code}/sections/refresh",
    response_model=SectionSnapshotRead,
    operation_id="refresh_course_sections",
    summary="Re-fetch one course's sections and seat counts from the data source",
)
def refresh_course_sections(
    code: str,
    kind: Optional[SectionKind] = Query(
        default=None, description='"N" lecture, "P" practice, or "L" lab.'
    ),
    service: CatalogService = Depends(get_catalog_service),
) -> SectionSnapshotRead:
    """Skips the seat cache but not the session: the stored token is still validated, and a
    course outside the student's own study data is still a 404. Later reads reuse the result."""

    sections, fetched_at = service.refresh_sections(code, kind)
    return SectionSnapshotRead(
        sections=[SectionRead.from_domain(s, fetched_at) for s in sections],
        fetched_at=fetched_at,
    )
