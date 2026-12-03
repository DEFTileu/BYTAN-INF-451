"""The course catalog page: the courses offered now, with filters. Signed-in students only."""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from bytan.admin_catalog import apply_metadata, metadata_overrides
from bytan.db import get_db
from bytan.domain.course_filter import CourseQuery, filter_courses, filter_options, offered_courses
from bytan.plan_service import CurriculumLoader
from bytan.routes.plan import curriculum_loader, refusals
from bytan.schemas import CatalogView, Weekday
from bytan.security import AuthContext, current_auth

router = APIRouter(prefix="/api/catalog")


@router.get("", response_model=CatalogView)
def catalog_view(
    q: str = Query(default="", max_length=100, description="Part of a course code or title"),
    credits: int | None = Query(default=None, ge=0, le=99),
    weekday: Weekday | None = Query(default=None, description="Courses with a section that meets on this day"),
    kind: Literal["mandatory", "elective"] | None = Query(default=None),
    department: str | None = Query(default=None, max_length=120),
    auth: AuthContext = Depends(current_auth),
    db: Session = Depends(get_db),
    load: CurriculumLoader = Depends(curriculum_loader),
) -> CatalogView:
    with refusals():
        data = load(False)
    offered = offered_courses(data.rows, data.courses, data.elective_options)
    overrides = metadata_overrides(db, [c.code for c in offered])
    offered = [apply_metadata(c, overrides) for c in offered]
    query = CourseQuery(text=q, credits=credits, weekday=weekday, kind=kind, department=department)
    return CatalogView(program=data.program or auth.account.program, total=len(offered),
                       courses=filter_courses(offered, query), filters=filter_options(offered))
