"""Auth API models.

Registration (BYTAN-12) and login/session (BYTAN-13).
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
