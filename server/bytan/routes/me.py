"""The signed-in student's own data: profile, transcript, study plan, preferences."""


from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from bytan.catalog import Catalog, Student
from bytan.data_source import get_catalog, get_student
from bytan.db import Account, get_db
from bytan.schemas import Me, MeUpdate, Preferences, Profile
from bytan.security import current_account

router = APIRouter(prefix="/api/me")


def me_of(acc: Account) -> Me:
    return Me.model_validate(acc, from_attributes=True)


@router.get("/profile")
def profile(acc: Account = Depends(current_account), student: Student = Depends(get_student),
            cat: Catalog = Depends(get_catalog)) -> Profile:
    return Profile(
        me=me_of(acc),
        transcript=student.transcript_rows(cat),
        study_plan=student.study_plan,
        preferences=Preferences(**(acc.preferences or {})),
    )


@router.patch("")
def update_me(body: MeUpdate, acc: Account = Depends(current_account), db: Session = Depends(get_db)) -> Me:
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(acc, field, value)
    db.commit()
    return me_of(acc)


@router.put("/preferences")
def set_preferences(body: Preferences, acc: Account = Depends(current_account),
                    db: Session = Depends(get_db)) -> Preferences:
    acc.preferences = body.model_dump()
    db.commit()
    return body
