"""Admin settings API models (BYTAN-77)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class AdminSettingsUpdate(BaseModel):
    sdu_sign_in_open: bool = Field(
        description="True lets any student sign in through SDU; admins can always sign in."
    )


class AdminSettingsRead(BaseModel):
    sdu_sign_in_open: bool = Field(description="The toggle as stored; default false.")
    data_source: Literal["fixture", "live"] = Field(
        description="Read-only: the deployment ceiling BYTAN_DATA_SOURCE. With fixture, SDU "
        "sign-in is disabled by the deployment and the toggle cannot take effect."
    )
    sdu_key_configured: bool = Field(
        description="Read-only: whether SDU_SESSION_KEY is a valid key. The key itself is never "
        "returned."
    )
