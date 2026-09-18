"""Shared API models: the error envelope and pagination.

These are the contract's types. Field names are snake_case and the generated TypeScript client
keeps them — one name per field, end to end.
"""

from __future__ import annotations

from typing import Any, Dict, Generic, List, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class ErrorDetail(BaseModel):
    code: str = Field(description="Stable snake_case identifier. Safe for the client to branch on.")
    message: str = Field(description="Human-readable English. May change between releases.")
    details: Dict[str, Any] = Field(
        default_factory=dict, description="Optional structured context."
    )


class ErrorResponse(BaseModel):
    """The envelope for every error BYTAN raises deliberately."""

    error: ErrorDetail


class Page(BaseModel, Generic[T]):
    items: List[T]
    total: int = Field(description="Total matching rows, ignoring limit and offset.")
    limit: int
    offset: int


class HealthResponse(BaseModel):
    status: str = "ok"
    environment: str
    data_source: str = Field(description='"fixture" (offline dataset) or "live" (SDU adapter).')
    version: str
