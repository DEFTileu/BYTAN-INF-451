"""The signed-in student's own data: profile, transcript, study plan, preferences."""


from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from bytan import sdu_live
from bytan.catalog import Student, catalog
from bytan.db import Account, get_db
from bytan.domain.grades import gpa, grade_point
from bytan.schemas import Me, MeUpdate, Preferences, Profile, SemesterSummary, TranscriptRow
from bytan.security import AuthContext, current_account, current_auth, is_admin

router = APIRouter(prefix="/api/me")


def me_of(acc: Account) -> Me:
    return Me.model_validate(acc, from_attributes=True).model_copy(update={"is_admin": is_admin(acc)})


def _history_rows(history: list[dict]) -> list[TranscriptRow]:
    rows = [TranscriptRow(code=h["code"], title=h["title"], grade=h["grade"], passed=h["passed"],
                          credits=h["credits"] or 0, semester=h["semester"], ects=h["ects"], kind=h["kind"],
                          in_progress=h["in_progress"], grade_point=None if h["in_progress"] else grade_point(h["grade"]))
            for h in history]
    return sorted(rows, key=lambda r: (r.semester or 99, r.code))


def _semesters(rows: list[TranscriptRow]) -> list[SemesterSummary]:
    order = list(dict.fromkeys(r.semester for r in rows))
    out = []
    for sem in order:
        graded = [r for r in rows if r.semester == sem and not r.in_progress]
        out.append(SemesterSummary(semester=sem, credits_earned=sum(r.credits for r in graded if r.passed),
                                   gpa=gpa((r.grade, r.credits) for r in graded)))
    return out


@router.get("/profile")
def profile(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> Profile:
    acc = auth.account
    live = sdu_live.load(db, auth, sections=False) if acc.source == "sdu" else None  # titles and grades only
    student = live.student(acc) if live else Student.of(acc)
    rows = _history_rows(live.history) if live else student.transcript_rows(catalog())
    graded = [r for r in rows if not r.in_progress]
    return Profile(
        me=me_of(acc),
        transcript=rows,
        gpa=gpa((r.grade, r.credits) for r in graded),
        credits_earned=sum(r.credits for r in graded if r.passed),
        semesters=_semesters(rows),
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
