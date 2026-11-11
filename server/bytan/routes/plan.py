from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from bytan.catalog import Catalog, Student
from bytan.data_source import get_catalog, get_student
from bytan.db import Account
from bytan.domain.eligibility import check_selection
from bytan.domain.recommend import recommend
from bytan.domain.timetable import build_variants
from bytan.schemas import ApiError, BuildRequest, BuildResult, PlanCheck, PlanCheckRequest, Preferences, Recommendation
from bytan.security import current_account

router = APIRouter(prefix="/api")


@router.post("/plan/check", response_model=PlanCheck)
def check_plan(body: PlanCheckRequest, student: Student = Depends(get_student),
               cat: Catalog = Depends(get_catalog)) -> PlanCheck:
    return check_selection(body.section_ids, cat, student)


@router.post("/plan/build", response_model=BuildResult)
def build_plan(body: BuildRequest, account: Account = Depends(current_account),
               cat: Catalog = Depends(get_catalog)):
    courses = []
    for code in body.course_codes:
        course = cat.get(code)
        if course is None:
            error = ApiError(error="not_found", message=f"There is no course {code.upper()} in the catalog.")
            return JSONResponse(status_code=404, content=error.model_dump())
        courses.append(course)
    prefs = body.preferences or Preferences.model_validate(account.preferences or {})
    return build_variants(courses, prefs)


@router.get("/recommendations", response_model=list[Recommendation])
def recommendations(student: Student = Depends(get_student),
                    cat: Catalog = Depends(get_catalog)) -> list[Recommendation]:
    return recommend(student, cat)
