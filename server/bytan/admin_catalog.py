"""BYTAN metadata is a sparse overlay on the requesting account's source courses."""

from collections.abc import Iterable
from typing import TypeVar

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from bytan import sdu_live
from bytan.catalog import catalog
from bytan.db import CourseOverride, FeatureFlag, RegistrationSetting
from bytan.demo_v2 import load_demo
from bytan.schemas import AdminCourse, AdminCourseUpdate, Course, CurriculumRow, ElectiveOption
from bytan.security import AuthContext, fail

CourseRecord = TypeVar("CourseRecord", Course, CurriculumRow, ElectiveOption, AdminCourse)
Overrides = dict[str, dict]


def metadata_overrides(db: Session, codes: Iterable[str]) -> Overrides:
    rows = db.scalars(select(CourseOverride).where(CourseOverride.code.in_(codes)))
    return {r.code: {k: v for k, v in (("title", r.title), ("credits", r.credits)) if v is not None} for r in rows}


def apply_metadata(course: CourseRecord, overrides: Overrides) -> CourseRecord:
    edits = overrides.get(course.code)
    return course.model_copy(update=edits) if edits else course


DEMO_DATA_FLAG = "demo_data"


def demo_data_enabled(db: Session) -> bool:
    return bool(db.scalar(select(FeatureFlag.enabled).where(FeatureFlag.name == DEMO_DATA_FLAG)))


def set_demo_data_enabled(db: Session, enabled: bool) -> None:
    stmt = insert(FeatureFlag).values(name=DEMO_DATA_FLAG, enabled=enabled)
    db.execute(stmt.on_conflict_do_update(index_elements=[FeatureFlag.name], set_={"enabled": enabled}))
    db.commit()


def uses_demo_data(db: Session, account) -> bool:
    return getattr(account, "source", "") != "sdu" or demo_data_enabled(db)


def admin_courses(db: Session, auth: AuthContext) -> dict[str, AdminCourse]:
    if not uses_demo_data(db, auth.account):
        legacy = sdu_live.load(db, auth, sections=False).catalog
        courses = {**legacy.courses, **sdu_live.load_curriculum(db, auth, sections=False).courses}
    else:
        courses = {**catalog().courses, **load_demo().courses}
    return {c.code: AdminCourse(code=c.code, title=c.title, credits=c.credits) for c in courses.values()}


def search_courses(db: Session, auth: AuthContext, query: str) -> list[AdminCourse]:
    source = admin_courses(db, auth)
    overrides = metadata_overrides(db, source)
    courses = (apply_metadata(course, overrides) for course in source.values())
    q = query.strip().casefold()
    return sorted((c for c in courses if q in c.code.casefold() or q in c.title.casefold()), key=lambda c: c.code)


def update_course(db: Session, auth: AuthContext, code: str, patch: AdminCourseUpdate) -> AdminCourse:
    course = admin_courses(db, auth).get(code.upper())
    if course is None:
        fail(404, "not_found", "Unknown course code")
    edits = patch.model_dump(exclude_unset=True)
    stmt = insert(CourseOverride).values(code=course.code, **edits)
    db.execute(stmt.on_conflict_do_update(index_elements=[CourseOverride.code], set_=edits))
    result = apply_metadata(course, metadata_overrides(db, [course.code]))
    db.commit()
    return result


def registration_open(db: Session) -> bool:
    value = db.scalar(select(RegistrationSetting.is_open).where(RegistrationSetting.id == 1))
    return value is not False


def set_registration_open(db: Session, is_open: bool) -> None:
    stmt = insert(RegistrationSetting).values(id=1, is_open=is_open)
    db.execute(stmt.on_conflict_do_update(index_elements=[RegistrationSetting.id], set_={"is_open": is_open}))
    db.commit()
