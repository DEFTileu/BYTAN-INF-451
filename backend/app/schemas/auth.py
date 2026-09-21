"""Auth API models.

Registration only (BYTAN-12). Login, sessions and tokens are BYTAN-13 and are not modeled here.
"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr = Field(description="Normalized (lower-cased) and stored as the account key.")
    password: str = Field(
        min_length=8,
        max_length=128,
        description="At least 8 characters. Checked as-is — BYTAN never sees an SDU password, "
        "so there is no portal policy to match.",
    )


class AccountRead(BaseModel):
    """The account, minus anything secret. Never the password, never the hash."""

    id: str
    email: EmailStr
    created_at: datetime
