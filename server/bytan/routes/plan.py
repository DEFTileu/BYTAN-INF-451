import importlib
from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from bytan import sdu_live
from bytan.admin_catalog import demo_data_enabled
from bytan.catalog import Catalog, Student
from bytan.data_source import get_catalog, get_student
from bytan.db import Account, ChatRow, get_db
from bytan.domain.eligibility import check_selection
from bytan.domain.recommend import recommend
from bytan.domain.timetable import build_variants
from bytan.plan_service import CurriculumLoader, PlanError, PlanService
from bytan.schemas import (
    ApiError,
    BuildRequest,
    BuildResult,
    ChecklistRequest,
    CourseFacts,
    CourseSections,
    ElectiveOptionsView,
    FinalizeRequest,
    FinalizeResponse,
    PlanCheck,
    PlanCheckRequest,
    PlanConflict,
    PlanOpsRequest,
    PlanOpsResult,
    PlanView,
    Preferences,
    Recommendation,
    RepairRequest,
    SeatRefresh,
    SelectAlternativeRequest,
    TermList,
)
from bytan.security import AuthContext, current_account, current_auth

router = APIRouter(prefix="/api")
semester_router = APIRouter()


@router.post("/plan/check", response_model=PlanCheck)
def check_plan(body: PlanCheckRequest, student: Student = Depends(get_student),
               cat: Catalog = Depends(get_catalog)) -> PlanCheck:
    return check_selection(body.section_ids, cat, student)


def demo_mode(db: Session = Depends(get_db)) -> bool:
    """Single per-request read of the admin demo-data flag shared by loader and PlanService."""
    return demo_data_enabled(db)


@router.post("/plan/build", response_model=BuildResult)
def build_plan(body: BuildRequest, account: Account = Depends(current_account),
               cat: Catalog = Depends(get_catalog), demo: bool = Depends(demo_mode)):
    courses = []
    for code in body.course_codes:
        course = cat.get(code)
        if course is None:
            error = ApiError(error="not_found", message=f"There is no course {code.upper()} in the catalog.")
            return JSONResponse(status_code=404, content=error.model_dump())
        courses.append(course)
    default_prefs = Preferences() if (demo and account.source == "sdu") else Preferences.model_validate(account.preferences or {})
    prefs = body.preferences or default_prefs
    return build_variants(courses, prefs)


@router.get("/recommendations", response_model=list[Recommendation])
def recommendations(student: Student = Depends(get_student),
                    cat: Catalog = Depends(get_catalog)) -> list[Recommendation]:
    return recommend(student, cat)


# ---------- the semester plan (spec §7.3) ----------

def curriculum_loader(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db),
                      demo: bool = Depends(demo_mode)) -> CurriculumLoader:
    """The student's curriculum data: the SDU adapter for SDU accounts, the demo for the others (or when the
    admin demo-data toggle is on). Both are looked up by name so this route works as soon as the module that
    provides them is there; until then the plan routes answer 503 and nothing else changes."""
    if auth.account.source == "sdu" and not demo:
        load = getattr(sdu_live, "load_curriculum", None)
        if load:
            return lambda refresh: load(db, auth, refresh=refresh)
    else:
        try:
            load_demo = getattr(importlib.import_module("bytan.demo_v2"), "load_demo", None)
        except ModuleNotFoundError:
            load_demo = None
        if load_demo:
            return lambda refresh: load_demo()

    def unavailable(refresh: bool):
        raise PlanError(503, "plan_data_unavailable", "The semester plan is not available for this account yet")

    return unavailable


def scope_plan_to_chat(chat_id: str, request: Request, auth: AuthContext = Depends(current_auth),
                       db: Session = Depends(get_db)) -> None:
    chat = db.get(ChatRow, chat_id)
    if chat is None or chat.account_id != auth.account.id:
        raise HTTPException(404, {"error": "not_found", "message": "Chat not found."})
    request.state.plan_chat_id = chat.id if chat.isolated_plan else None


def plan_service(request: Request, auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db),
                 load: CurriculumLoader = Depends(curriculum_loader), demo: bool = Depends(demo_mode)) -> PlanService:
    return PlanService(db, auth.account, load, chat_id=getattr(request.state, "plan_chat_id", None),
                       demo_override=(auth.account.source == "sdu" and demo))


@contextmanager
def refusals() -> Iterator[None]:
    """A refused request leaves as the flat error shape; a version conflict carries the fresh view."""
    try:
        yield
    except PlanError as error:
        body: dict = {"error": error.error, "message": error.message}
        if error.view is not None:
            body["view"] = error.view.model_dump(mode="json")
        raise HTTPException(status_code=error.status, detail=body) from error


def _term(service: PlanService, term: str | None) -> str:
    return term or service.terms().default_term_id


CONFLICT = {409: {"model": PlanConflict, "description": "The plan changed since expected_version"}}


@router.get("/terms", response_model=TermList)
def terms(service: PlanService = Depends(plan_service)) -> TermList:
    with refusals():
        return service.terms()


@semester_router.get("/plan", response_model=PlanView)
def plan_view(term: str | None = Query(default=None), service: PlanService = Depends(plan_service)) -> PlanView:
    with refusals():
        return service.view(_term(service, term))


@semester_router.post("/plan/ops", response_model=PlanOpsResult, responses=CONFLICT)
def plan_ops(body: PlanOpsRequest, term: str | None = Query(default=None),
             service: PlanService = Depends(plan_service)) -> PlanOpsResult:
    with refusals():
        return service.apply(_term(service, term), body.ops, "student", body.expected_version)


@semester_router.post("/plan/preview", response_model=PlanOpsResult)
def plan_preview(body: PlanOpsRequest, term: str | None = Query(default=None),
                 service: PlanService = Depends(plan_service)) -> PlanOpsResult:
    with refusals():
        return service.preview(_term(service, term), body.ops, "student")


@semester_router.post("/plan/alternatives", response_model=PlanView)
def plan_alternatives(term: str | None = Query(default=None), service: PlanService = Depends(plan_service)) -> PlanView:
    with refusals():
        return service.alternatives(_term(service, term))


@semester_router.post("/plan/select", response_model=PlanOpsResult, responses=CONFLICT)
def plan_select(body: SelectAlternativeRequest, term: str | None = Query(default=None),
                service: PlanService = Depends(plan_service)) -> PlanOpsResult:
    with refusals():
        return service.select(_term(service, term), body.alternative_id, body.expected_version)


@semester_router.post("/plan/refresh", response_model=SeatRefresh)
def plan_refresh(term: str | None = Query(default=None), service: PlanService = Depends(plan_service)) -> SeatRefresh:
    with refusals():
        return service.refresh_seats(_term(service, term))


@semester_router.post("/plan/repair", response_model=PlanOpsResult, responses=CONFLICT)
def plan_repair(body: RepairRequest, term: str | None = Query(default=None),
                service: PlanService = Depends(plan_service)) -> PlanOpsResult:
    with refusals():
        return service.apply_repair(_term(service, term), body.proposal_id, body.expected_version)


@semester_router.post("/plan/finalize", response_model=FinalizeResponse, responses=CONFLICT)
def plan_finalize(body: FinalizeRequest, term: str | None = Query(default=None),
                  service: PlanService = Depends(plan_service)) -> FinalizeResponse:
    with refusals():
        return service.finalize(_term(service, term), body.confirmed, body.expected_version)


@semester_router.post("/plan/undo", response_model=PlanOpsResult, responses={409: {"model": ApiError, "description": "Nothing to undo"}})
def plan_undo(term: str | None = Query(default=None), service: PlanService = Depends(plan_service)) -> PlanOpsResult:
    with refusals():
        return service.undo(_term(service, term))


@semester_router.get("/plan/electives/{slot}", response_model=ElectiveOptionsView)
def plan_electives(slot: str, term: str | None = Query(default=None),
                   service: PlanService = Depends(plan_service)) -> ElectiveOptionsView:
    with refusals():
        return service.electives(_term(service, term), slot)


@semester_router.get("/plan/sections/{code}", response_model=CourseSections)
def plan_sections(code: str, term: str | None = Query(default=None),
                  service: PlanService = Depends(plan_service)) -> CourseSections:
    with refusals():
        return service.sections(_term(service, term), code)


@semester_router.get("/plan/courses/{code}", response_model=CourseFacts)
def plan_course(code: str, term: str | None = Query(default=None),
                service: PlanService = Depends(plan_service)) -> CourseFacts:
    with refusals():
        return service.course(_term(service, term), code)


@semester_router.put("/plan/checklist", response_model=PlanView)
def plan_checklist(body: ChecklistRequest, term: str | None = Query(default=None),
                   service: PlanService = Depends(plan_service)) -> PlanView:
    with refusals():
        return service.set_checklist(_term(service, term), body.done)


router.include_router(semester_router)
router.include_router(semester_router, prefix="/planner/chats/{chat_id}", dependencies=[Depends(scope_plan_to_chat)])
