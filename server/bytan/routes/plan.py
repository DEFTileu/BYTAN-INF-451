from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from bytan.catalog import catalog, Student
from bytan.db import Account
from bytan.domain.eligibility import check_selection
from bytan.domain.recommend import recommend
from bytan.domain.timetable import build_variants
from bytan.schemas import ApiError, BuildRequest, BuildResult, PlanCheck, PlanCheckRequest, Preferences, Recommendation
from bytan.security import current_account

router = APIRouter(prefix="/api")


@router.post("/plan/check", response_model=PlanCheck)
def check_plan(body: PlanCheckRequest, account: Account = Depends(current_account)) -> PlanCheck:
    return check_selection(body.section_ids, catalog(), Student.of(account))


@router.post("/plan/build", response_model=BuildResult)
def build_plan(body: BuildRequest, account: Account = Depends(current_account)):
    cat = catalog()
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
def recommendations(account: Account = Depends(current_account)) -> list[Recommendation]:
    return recommend(Student.of(account), catalog())
