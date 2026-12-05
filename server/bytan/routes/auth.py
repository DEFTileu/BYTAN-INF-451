"""Email sign-up, sign-in and sign-out. The SDU sign-in routes live in routes/sdu.py."""

import re

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from bytan.admin_catalog import demo_data_enabled
from bytan.catalog import demo_student
from bytan.config import settings
from bytan.db import Account, get_db
from bytan.routes.me import me_of
from bytan.schemas import Credentials, Me, SignInMethods
from bytan.security import (
    DUMMY_HASH, AuthContext, RefreshRaced, clear_cookies, current_account, current_auth, end_all_sessions, end_session, fail,
    hash_password, refresh_session, start_session, verify_password,
)

router = APIRouter(prefix="/api/auth")
EMAIL = re.compile(r"[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+")


def _find(db: Session, email: str) -> Account | None:
    return db.scalar(select(Account).where(Account.email == email))


@router.get("/methods")
def methods() -> SignInMethods:
    return SignInMethods(email=settings().email_sign_in, sdu=bool(settings().sdu_client_id))


def _email_enabled() -> None:
    if not settings().email_sign_in:
        fail(404, "not_found", "Sign in with your SDU account")


@router.post("/register")
def register(body: Credentials, response: Response, db: Session = Depends(get_db)) -> Me:
    _email_enabled()
    email = body.email.strip().lower()
    if not EMAIL.fullmatch(email):
        fail(422, "invalid_email", "Enter a valid email address")
    if email.rsplit("@", 1)[1] in {"sdu.edu.kz", "stu.sdu.edu.kz"}:
        fail(422, "invalid_email", "Use SDU Platform to sign in with your SDU email")
    if _find(db, email):
        fail(409, "email_taken", "An account with this email already exists")
    seed = demo_student()
    account = Account(email=email, password_hash=hash_password(body.password), program=seed["program"],
                      year=seed["year"], credit_limit=seed["credit_limit"], interests=seed["interests"],
                      study_plan=seed["study_plan"], transcript=seed["transcript"])
    db.add(account)
    try:
        db.commit()
    except IntegrityError:  # two registrations for one email raced past the check above
        db.rollback()
        fail(409, "email_taken", "An account with this email already exists")
    start_session(response, db, account)
    return me_of(account, demo_data=demo_data_enabled(db))


@router.post("/login")
def login(body: Credentials, response: Response, db: Session = Depends(get_db)) -> Me:
    _email_enabled()
    account = _find(db, body.email.strip().lower())
    stored = account.password_hash if account and account.password_hash else DUMMY_HASH
    if not verify_password(body.password, stored) or account is None:
        fail(401, "bad_credentials", "Email or password is wrong")
    start_session(response, db, account)
    return me_of(account, demo_data=demo_data_enabled(db))


@router.post("/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db)) -> Response:
    response = Response(status_code=204)
    end_session(request, response, db)
    return response


@router.post("/refresh", status_code=204)
def refresh(request: Request, db: Session = Depends(get_db)) -> Response:
    response = Response(status_code=204)
    try:
        fresh = refresh_session(request, response, db)
    except RefreshRaced:  # keep the cookies: the winning request has just set the new ones
        return JSONResponse({"error": "refresh_invalid", "message": "Sign in again"}, status_code=401)
    if fresh is None:
        response = JSONResponse({"error": "refresh_invalid", "message": "Sign in again"}, status_code=401)
        clear_cookies(response)
    return response


@router.post("/logout-all", status_code=204)
def logout_all(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> Response:
    response = Response(status_code=204)
    end_all_sessions(response, db, auth.account)
    return response


@router.get("/me")
def me(acc: Account = Depends(current_account), db: Session = Depends(get_db)) -> Me:
    return me_of(acc, demo_data=demo_data_enabled(db))
