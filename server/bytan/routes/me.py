"""The signed-in student's own data: profile, transcript, study plan, preferences."""

import re

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from bytan.catalog import Student, catalog
from bytan.db import Account, get_db
from bytan.schemas import Me, MeUpdate, Preferences, Profile
from bytan.security import current_account, fail

router = APIRouter(prefix="/api/me")
CLOCK = re.compile(r"([01]\d|2[0-3]):[0-5]\d")


def me_of(acc: Account) -> Me:
    return Me.model_validate(acc, from_attributes=True)


@router.get("/profile")
def profile(acc: Account = Depends(current_account)) -> Profile:
    return Profile(
        me=me_of(acc),
        transcript=Student.of(acc).transcript_rows(catalog()),
        study_plan=acc.study_plan or [],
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
    if body.earliest_start is not None and not CLOCK.fullmatch(body.earliest_start):
        fail(422, "invalid_time", "Earliest start must look like 10:30")
    acc.preferences = body.model_dump()
    db.commit()
    return body
