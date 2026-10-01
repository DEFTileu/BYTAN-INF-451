"""Auth API models.

Registration (BYTAN-12, BYTAN-83), login/session (BYTAN-13) and the account record the settings
screen reads back (BYTAN-54).
"""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.account import PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH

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

    @classmethod
    def from_model(cls, account: AccountModel, is_admin: bool = False) -> AccountRead:
        """The one place an ``AccountModel`` becomes this response.

        Explicit rather than ``from_attributes``: adding a column to ``accounts`` must not be able
        to publish it by accident, and ``password_hash`` lives on that model.
        """

        return cls(
            id=account.id,
            email=account.email,
            created_at=account.created_at,
            first_name=account.first_name,
            last_name=account.last_name,
            is_admin=is_admin,
        )


class SduLoginRequest(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)

    student_id: str = Field(
        min_length=1,
        max_length=32,
        pattern=r"^[A-Za-z0-9._-]+$",
        description="The SDU student number. Forwarded to the portal and used to derive the "
        "account e-mail (<student_id>@stu.sdu.edu.kz).",
    )
    password: str = Field(
        min_length=1,
        max_length=128,
        description="The SDU portal password. Forwarded to the portal and never stored or logged.",
    )


class SduVerifyRequest(SduLoginRequest):
    model_config = ConfigDict(hide_input_in_errors=True)

    challenge_id: str = Field(
        min_length=1,
        max_length=128,
        description="The opaque id returned by the sign-in step that asked for a code.",
    )
    code: str = Field(
        min_length=1,
        max_length=32,
        description="The 2FA code the portal e-mailed. The password is resent because the portal "
        "needs username, password and code together.",
    )


class SduLoginResponse(BaseModel):
    requires_2fa: bool = Field(
        description="True when the portal e-mailed a code; no session exists yet."
    )
    challenge_id: Optional[str] = Field(
        default=None, description="Set when requires_2fa; pass it to the verify step."
    )
    account: Optional[AccountRead] = Field(
        default=None, description="Set when signed in; the session cookie was issued."
    )


class SignInMethod(BaseModel):
    available: bool


class SignInMethods(BaseModel):
    sdu: SignInMethod = Field(
        description="True when BYTAN_DATA_SOURCE=live and SDU_SESSION_KEY is a valid key."
    )
    sdu_platform: SignInMethod = Field(
        description="True when BYTAN_DATA_SOURCE=live, SDU_SESSION_KEY is a valid key and "
        "SDU_PLATFORM_CLIENT_ID is set."
    )
    email: SignInMethod = Field(description="Always available: existing accounts on fixtures.")
    email_registration: SignInMethod = Field(
        description="True only when neither sdu nor sdu_platform is available: with an SDU door "
        "open, accounts come from SDU sign-in and POST /auth/register answers 403."
    )
