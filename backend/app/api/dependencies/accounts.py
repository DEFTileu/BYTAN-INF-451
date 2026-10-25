"""Account service providers. Kept apart from ``services.py`` so ``auth.py`` and
``data_source.py`` can depend on them without an import cycle."""

from __future__ import annotations

from fastapi import Depends
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.services.account import AccountSettingsService
from app.services.auth import AccountService
from app.services.sessions import SessionService


def get_account_service(session: Session = Depends(get_session)) -> AccountService:
    """Registration and login — see app/db/session.py."""

    return AccountService(session)


def get_account_settings_service(
    session: Session = Depends(get_session),
) -> AccountSettingsService:
    return AccountSettingsService(session)


def get_session_service(session: Session = Depends(get_session)) -> SessionService:
    return SessionService(session)
