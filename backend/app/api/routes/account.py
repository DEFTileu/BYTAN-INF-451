"""Account settings endpoints (BYTAN-54).

Everything here requires a session (``Depends(get_current_account)``) and changes something the
signed-in student owns. Each route parses a body, calls one service method and maps the result;
which changes additionally need the current password is decided in ``app.services.account``, not
here.

``PUT``, not ``PATCH``: every body is a complete replacement of the fields it names, so
there is no "omitted means unchanged" semantics for a client to get wrong. ``PUT`` on the name in
particular is what makes ``null`` mean "clear it" (see ``AccountNameUpdate``).
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends

from app.api.dependencies.accounts import get_account_settings_service
from app.api.dependencies.admin import get_admin_policy
from app.api.dependencies.auth import get_current_account
from app.api.dependencies.data_source import get_data_repository
from app.domain.models import Preferences
from app.models.account import AccountModel
from app.models.student import StudentModel
from app.repositories.protocols import DataRepository
from app.schemas.account import (
    AccountEmailUpdate,
    AccountNameUpdate,
    PreferenceRead,
    PreferenceUpdate,
    StudentStudiesRead,
    StudentStudiesUpdate,
)
from app.schemas.auth import AccountRead
from app.schemas.common import ErrorResponse, ProfileSource, profile_source_for
from app.services.account import AccountSettingsService
from app.services.admin import AdminPolicy

router = APIRouter(prefix="/account", tags=["account"])

_UNAUTHENTICATED_RESPONSE = {
    401: {
        "model": ErrorResponse,
        "description": "No valid session (code: not_authenticated).",
    }
}

_SDU_READ_ONLY_RESPONSE = {
    409: {
        "model": ErrorResponse,
        "description": "The account signs in with SDU Platform, so this comes from there and is "
        "read-only (code: sdu_profile_read_only).",
    }
}

_WRONG_PASSWORD_RESPONSE = {
    401: {
        "model": ErrorResponse,
        "description": "Either there is no valid session (code: not_authenticated) or the current "
        "password is wrong (code: invalid_credentials). The invalid_credentials response is "
        "identical to a failed login — nothing says which field was wrong.",
    }
}


def _to_studies_read(student: StudentModel) -> StudentStudiesRead:
    return StudentStudiesRead(
        program=student.program, year=student.year, credit_limit=student.credit_limit
    )


@router.put(
    "/name",
    response_model=AccountRead,
    operation_id="update_account_name",
    summary="Set or clear the student's first and last name",
    responses={**_UNAUTHENTICATED_RESPONSE, **_SDU_READ_ONLY_RESPONSE},
)
def update_account_name(
    body: AccountNameUpdate,
    account: AccountModel = Depends(get_current_account),
    service: AccountSettingsService = Depends(get_account_settings_service),
    policy: AdminPolicy = Depends(get_admin_policy),
) -> AccountRead:
    updated = service.update_name(account, first_name=body.first_name, last_name=body.last_name)
    return AccountRead.from_model(updated, policy.is_admin(updated))


@router.put(
    "/email",
    response_model=AccountRead,
    operation_id="update_account_email",
    summary="Change the login email, confirming with the current password",
    responses={
        **_WRONG_PASSWORD_RESPONSE,
        400: {
            "model": ErrorResponse,
            "description": "The address is not an @sdu.edu.kz one (code: validation_error).",
        },
        409: {
            "model": ErrorResponse,
            "description": "Another account already uses that address "
            "(code: email_already_registered).",
        },
    },
)
def update_account_email(
    body: AccountEmailUpdate,
    account: AccountModel = Depends(get_current_account),
    service: AccountSettingsService = Depends(get_account_settings_service),
    policy: AdminPolicy = Depends(get_admin_policy),
) -> AccountRead:
    updated = service.update_email(
        account, current_password=body.current_password, new_email=body.email
    )
    return AccountRead.from_model(updated, policy.is_admin(updated))


@router.get(
    "/studies",
    response_model=Optional[StudentStudiesRead],
    operation_id="get_account_studies",
    summary="Get the programme and year: saved by an e-mail account, read from SDU Platform "
    "for an SDU account",
    responses=_UNAUTHENTICATED_RESPONSE,
)
def get_account_studies(
    account: AccountModel = Depends(get_current_account),
    service: AccountSettingsService = Depends(get_account_settings_service),
    repository: DataRepository = Depends(get_data_repository),
) -> Optional[StudentStudiesRead]:
    """``null`` means "nothing saved yet" — never the fixture demo student (see the service).

    An SDU account is never null: its studies are read from SDU Platform and flagged read-only.
    """

    if profile_source_for(account.auth_method) is ProfileSource.SDU_PLATFORM:
        platform_student = repository.default_student()
        return StudentStudiesRead(
            program=platform_student.program,
            year=platform_student.year,
            credit_limit=platform_student.credit_limit,
            source=ProfileSource.SDU_PLATFORM,
            editable=False,
        )
    student = service.get_studies(account)
    return _to_studies_read(student) if student is not None else None


@router.put(
    "/studies",
    response_model=StudentStudiesRead,
    operation_id="update_account_studies",
    summary="Set the programme and year of study",
    responses={**_UNAUTHENTICATED_RESPONSE, **_SDU_READ_ONLY_RESPONSE},
)
def update_account_studies(
    body: StudentStudiesUpdate,
    account: AccountModel = Depends(get_current_account),
    service: AccountSettingsService = Depends(get_account_settings_service),
) -> StudentStudiesRead:
    """The first save creates the pseudonymous student record and links it to the account."""

    student = service.save_studies(account, program=body.program, year=body.year)
    return _to_studies_read(student)


def _to_preference_read(prefs: Preferences) -> PreferenceRead:
    return PreferenceRead(
        earliest_start=prefs.earliest_start,
        latest_end=prefs.latest_end,
        preferred_free_days=list(prefs.preferred_free_days),
        preferred_instructors=list(prefs.preferred_instructors),
        max_credits=prefs.max_credits,
    )


@router.get(
    "/preferences",
    response_model=Optional[PreferenceRead],
    operation_id="get_account_preferences",
    summary="Get the student's timetable preferences, or null if not set",
    responses=_UNAUTHENTICATED_RESPONSE,
)
def get_account_preferences(
    account: AccountModel = Depends(get_current_account),
    service: AccountSettingsService = Depends(get_account_settings_service),
) -> Optional[PreferenceRead]:
    """``null`` means "nothing saved yet" — no linked student record or no preferences."""

    prefs = service.get_preferences(account)
    return _to_preference_read(prefs) if prefs is not None else None


@router.put(
    "/preferences",
    response_model=PreferenceRead,
    operation_id="update_account_preferences",
    summary="Set the student's timetable preferences",
    responses={
        **_UNAUTHENTICATED_RESPONSE,
        404: {
            "model": ErrorResponse,
            "description": "The account has no student record yet (code: not_found).",
        },
    },
)
def update_account_preferences(
    body: PreferenceUpdate,
    account: AccountModel = Depends(get_current_account),
    service: AccountSettingsService = Depends(get_account_settings_service),
) -> PreferenceRead:
    """Create or replace the student's preferences for timetable scheduling."""

    prefs = Preferences(
        earliest_start=body.earliest_start,
        latest_end=body.latest_end,
        preferred_free_days=tuple(body.preferred_free_days),
        preferred_instructors=tuple(body.preferred_instructors),
        max_credits=body.max_credits,
    )
    return _to_preference_read(service.save_preferences(account, prefs))
