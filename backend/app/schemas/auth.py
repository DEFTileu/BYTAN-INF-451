"""Auth API models.

Registration (BYTAN-12), login/session (BYTAN-13) and the account record the settings screen reads
back (BYTAN-54).
"""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Optional

from pydantic import BaseModel, EmailStr, Field

if TYPE_CHECKING:  # pragma: no cover - typing only, never imported at runtime
    # A schema must not depend on the persistence layer at runtime; the mapping below is written
    # out field by field precisely so nothing is picked up implicitly.
    from app.models.account import AccountModel


class RegisterRequest(BaseModel):
    email: EmailStr = Field(
        description="Must be an @sdu.edu.kz address. Normalized (trimmed and lower-cased) and "
        "stored as the account key; see app.core.email."
    )
    password: str = Field(
        min_length=8,
        max_length=128,
        description="At least 8 characters. Checked as-is — BYTAN never sees an SDU password, "
        "so there is no portal policy to match.",
    )


class LoginRequest(BaseModel):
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

    @classmethod
    def from_model(cls, account: AccountModel) -> AccountRead:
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
        )
