"""Account table.

An account is BYTAN's own login record — created in our database only, never on the live SDU
portal (CLAUDE.md §4, §6). It is deliberately separate from ``StudentModel``: ``StudentModel.id``
stays pseudonymous (see its docstring), and ``accounts`` is the *only* table where a student's
email lives. It is never exported to fixtures, prompts or logs (CLAUDE.md §11).

``student_id`` is a nullable link a later story can populate to attach the pseudonymous student
profile to this account; that attachment is out of scope for BYTAN-12 (registration only).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def new_account_id() -> str:
    """A stable opaque id — not the email, not a database-visible sequence."""

    return uuid.uuid4().hex


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AccountModel(Base):
    __tablename__ = "accounts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_account_id)
    #: Always lower-cased/normalized before it is stored; see app.services.auth.
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    student_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("students.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
