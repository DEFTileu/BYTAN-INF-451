"""Account table.

An account is BYTAN's own login record — created in our database only, never on the live SDU
portal (CLAUDE.md §4, §6). It is deliberately separate from ``StudentModel``: ``StudentModel.id``
stays pseudonymous (see its docstring), and ``accounts`` is the *only* table where a student's
email lives. It is never exported to fixtures, prompts or logs (CLAUDE.md §11).

``student_id`` links this account to its pseudonymous student profile. It stays nullable: an
account exists from the moment it registers, while a ``StudentModel`` row only appears once the
student saves their studies (program and year) from the account settings screen — see
``app.services.account.AccountSettingsService.save_studies``, which derives the handle through
``app.repositories.sdu.anonymize`` rather than inventing a second scheme.

``first_name``/``last_name`` are the one exception to "no identifying data outside this table", and
they are confined to it for the same reason ``email`` is: they are what the student typed about
themselves, they never reach a fixture, a prompt, a log or an export, and ``StudentModel`` stays
free of them so the pseudonymous half of the schema remains pseudonymous (CLAUDE.md §11).
"""

from __future__ import annotations

import enum
import uuid
from datetime import datetime, time, timezone
from typing import Optional

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, Integer, String, Time, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def new_account_id() -> str:
    """A stable opaque id — not the email, not a database-visible sequence."""

    return uuid.uuid4().hex


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AuthMethod(str, enum.Enum):
    """The door an account signs in through; stored on the row, never in the session token."""

    LOCAL = "local"
    SDU = "sdu"


class AccountModel(Base):
    __tablename__ = "accounts"
    __table_args__ = (
        CheckConstraint("auth_method IN ('local', 'sdu')", name="ck_accounts_auth_method"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_account_id)
    #: Always lower-cased/normalized before it is stored; see app.services.auth.
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    #: NULL for an ``sdu`` account: it signs in through SDU Platform and has no local password.
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    auth_method: Mapped[str] = mapped_column(
        String(16), nullable=False, default=AuthMethod.LOCAL.value, server_default=text("'local'")
    )
    #: Set only for ``sdu`` accounts: how SDU Platform sign-in finds the account, whatever the
    #: domain of its e-mail. Lower-cased.
    sdu_student_number: Mapped[Optional[str]] = mapped_column(
        String(32), nullable=True, unique=True
    )
    #: Optional, and NULL rather than "" when unset — "the student has not told us their name" and
    #: "the student's name is the empty string" are different facts. The service normalizes a blank
    #: submission to NULL so only one of them is ever representable.
    first_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    last_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    student_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("students.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class AccountPreferenceModel(Base):
    """An account's timetable preferences — soft constraints for scheduling.

    Keyed by the account, not by ``StudentModel``: an SDU account never has a local student row
    (its studies come from the portal and are not editable), yet must still save preferences.
    """

    __tablename__ = "account_preferences"

    account_id: Mapped[str] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True
    )
    earliest_start: Mapped[Optional[time]] = mapped_column(Time, nullable=True)
    latest_end: Mapped[Optional[time]] = mapped_column(Time, nullable=True)
    preferred_free_days: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    preferred_instructors: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    max_credits: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
