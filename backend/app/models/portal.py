"""Server-side state of an SDU portal sign-in.

Neither table ever holds the SDU password, and the PHPSESSID is stored only Fernet-encrypted
(``app.core.session_crypto``).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _new_id() -> str:
    return uuid.uuid4().hex


class PortalSessionModel(Base):
    """The signed-in portal session of an ``sdu`` account; one row per account."""

    __tablename__ = "portal_sessions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_new_id)
    account_id: Mapped[str] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    encrypted_phpsessid: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class PortalChallengeModel(Base):
    """A pending 2FA step: the portal e-mailed a code and is waiting for it. Single-use."""

    __tablename__ = "portal_challenges"

    #: The opaque ``challenge_id`` handed to the browser.
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    #: Keyed HMAC of the student id (``anonymize_student_id``), never the raw id.
    student_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    encrypted_phpsessid: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
