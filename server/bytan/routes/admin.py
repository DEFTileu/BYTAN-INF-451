"""Manage BYTAN course metadata and the registration window."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from bytan.admin_catalog import registration_open, search_courses, set_registration_open, update_course
from bytan.db import get_db
from bytan.schemas import AdminCourse, AdminCourseUpdate, RegistrationWindow
from bytan.security import AuthContext, current_auth, fail, is_admin


def require_admin(auth: AuthContext = Depends(current_auth)) -> AuthContext:
    if not is_admin(auth.account):
        fail(403, "forbidden", "Administrator access required")
    return auth


router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])


@router.get("/courses", operation_id="adminSearchCourses")
def courses(q: str = "", auth: AuthContext = Depends(require_admin), db: Session = Depends(get_db)) -> list[AdminCourse]:
    return search_courses(db, auth, q)


@router.patch("/courses/{code}", operation_id="adminUpdateCourse")
def patch_course(code: str, body: AdminCourseUpdate, auth: AuthContext = Depends(require_admin),
                 db: Session = Depends(get_db)) -> AdminCourse:
    return update_course(db, auth, code, body)


@router.get("/registration-window", operation_id="adminGetRegistrationWindow")
def window(db: Session = Depends(get_db)) -> RegistrationWindow:
    return RegistrationWindow(is_open=registration_open(db))


@router.put("/registration-window", operation_id="adminSetRegistrationWindow")
def set_window(body: RegistrationWindow, db: Session = Depends(get_db)) -> RegistrationWindow:
    set_registration_open(db, body.is_open)
    return body
