"""Manage BYTAN course metadata and the registration window, and read accounts and their activity."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from bytan.admin_catalog import (
    demo_data_enabled, registration_open, search_courses, set_demo_data_enabled, set_registration_open, update_course,
)
from bytan.admin_users import list_users, user_detail
from bytan.db import get_db
from bytan.schemas import AdminCourse, AdminCourseUpdate, AdminUser, AdminUserDetail, DemoDataMode, RegistrationWindow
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


@router.get("/demo-data", operation_id="adminGetDemoData")
def demo_data(db: Session = Depends(get_db)) -> DemoDataMode:
    return DemoDataMode(enabled=demo_data_enabled(db))


@router.put("/demo-data", operation_id="adminSetDemoData")
def set_demo_data(body: DemoDataMode, db: Session = Depends(get_db)) -> DemoDataMode:
    set_demo_data_enabled(db, body.enabled)
    return body


@router.get("/users", operation_id="adminListUsers")
def users(db: Session = Depends(get_db)) -> list[AdminUser]:
    return list_users(db)


@router.get("/users/{account_id}", operation_id="adminGetUser")
def user(account_id: str, db: Session = Depends(get_db)) -> AdminUserDetail:
    return user_detail(db, account_id)
