"""Auth API models.

Registration (BYTAN-12, BYTAN-83), login/session (BYTAN-13) and the account record the settings
screen reads back (BYTAN-54).
"""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.account import PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH
from app.schemas.common import (
    PROFILE_EDITABLE_DESCRIPTION,
    PROFILE_SOURCE_DESCRIPTION,
    ProfileSource,
    profile_source_for,
)

if TYPE_CHECKING:  # pragma: no cover - typing only, never imported at runtime
    # A schema must not depend on the persistence layer at runtime; the mapping below is written
    # out field by field precisely so nothing is picked up implicitly.
    from app.models.account import AccountModel


class RegisterRequest(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)

    email: EmailStr = Field(
        description="Must be an @sdu.edu.kz address. Normalized (trimmed and lower-cased) and "
        "stored as the account key; see app.core.email."
    )
    password: str = Field(
        min_length=PASSWORD_MIN_LENGTH,
        max_length=PASSWORD_MAX_LENGTH,
        description="Between 8 and 128 characters.",
    )


class LoginRequest(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)

    email: EmailStr = Field(description="Matched case-insensitively against the stored account.")
    password: str = Field(
        max_length=128,
        description="Checked as-is against the stored hash. No length policy is enforced here — "
        "a wrong password of any length fails the same generic way.",
    )


class AccountRead(BaseModel):
    """The account, minus anything secret. Never the password, never the hash."""

    id: str
    email: EmailStr
    created_at: datetime
    first_name: Optional[str] = Field(
        default=None,
        description="Null when the student has not given one. BYTAN never derives it from the "
        "email address.",
    )
    last_name: Optional[str] = Field(
        default=None, description="Null when the student has not given one."
    )
    is_admin: bool = Field(
        default=False,
        description="True for an SDU account whose student number is on the server's admin list.",
    )
    profile_source: ProfileSource = Field(
        default=ProfileSource.BYTAN, description=PROFILE_SOURCE_DESCRIPTION
    )
    profile_editable: bool = Field(default=True, description=PROFILE_EDITABLE_DESCRIPTION)

    @classmethod
    def from_model(cls, account: AccountModel, is_admin: bool = False) -> AccountRead:
        """The one place an ``AccountModel`` becomes this response.

        Explicit rather than ``from_attributes``: adding a column to ``accounts`` must not be able
        to publish it by accident, and ``password_hash`` lives on that model.
        """

        source = profile_source_for(account.auth_method)

        return cls(
            id=account.id,
            email=account.email,
            created_at=account.created_at,
            first_name=account.first_name,
            last_name=account.last_name,
            is_admin=is_admin,
            profile_source=source,
            profile_editable=source is ProfileSource.BYTAN,
        )


class SignInMethod(BaseModel):
    available: bool


class SignInMethods(BaseModel):
    sdu_platform: SignInMethod = Field(
        description="True when BYTAN_DATA_SOURCE=live, SDU_SESSION_KEY is a valid key and "
        "SDU_PLATFORM_CLIENT_ID is set. The only SDU sign-in door."
    )
    email: SignInMethod = Field(description="Always available: existing accounts on fixtures.")
    email_registration: SignInMethod = Field(
        description="True only when sdu_platform is not available: with SDU Platform sign-in "
        "available, accounts come from it and POST /auth/register answers 403."
    )
