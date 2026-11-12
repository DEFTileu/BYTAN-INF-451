"""The signed-in student's own data: profile, transcript, study plan, preferences."""


from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from bytan import sdu_live
from bytan.catalog import Student, catalog
from bytan.db import Account, get_db
from bytan.schemas import Me, MeUpdate, Preferences, Profile
from bytan.security import AuthContext, current_account, current_auth

router = APIRouter(prefix="/api/me")


def me_of(acc: Account) -> Me:
    return Me.model_validate(acc, from_attributes=True)


@router.get("/profile")
def profile(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> Profile:
    acc = auth.account
    live = sdu_live.load(db, auth, sections=False) if acc.source == "sdu" else None  # titles and grades only
    cat = live.catalog if live else catalog()
    student = live.student(acc) if live else Student.of(acc)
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
