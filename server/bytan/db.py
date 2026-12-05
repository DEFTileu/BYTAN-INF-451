"""PostgreSQL tables and the session dependency. Schema changes go through Alembic (migrations/)."""

import uuid
from collections.abc import Iterator
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

from bytan.config import assert_local_db, settings

Json = JSON().with_variant(JSONB(), "postgresql")


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class Base(DeclarativeBase):
    pass


class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), default="")
    sdu_id: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    first_name: Mapped[str] = mapped_column(String(80), default="")
    last_name: Mapped[str] = mapped_column(String(80), default="")
    program: Mapped[str] = mapped_column(String(120), default="")
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    credit_limit: Mapped[int] = mapped_column(Integer, default=21)
    source: Mapped[str] = mapped_column(String(8), default="email")
    language: Mapped[str] = mapped_column(String(2), default="en")
    theme: Mapped[str] = mapped_column(String(8), default="system")
    interests: Mapped[list] = mapped_column(Json, default=list)
    study_plan: Mapped[list] = mapped_column(Json, default=list)
    transcript: Mapped[list] = mapped_column(Json, default=list, doc="[{code, title, grade, passed, credits}]")
    preferences: Mapped[dict] = mapped_column(Json, default=dict)
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CourseOverride(Base):
    __tablename__ = "course_overrides"
    code: Mapped[str] = mapped_column(String, primary_key=True)
    title: Mapped[str | None] = mapped_column(String(200))
    credits: Mapped[int | None] = mapped_column(Integer)


class RegistrationSetting(Base):
    __tablename__ = "registration_window"
    __table_args__ = (CheckConstraint("id = 1", name="ck_registration_window_singleton"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    is_open: Mapped[bool] = mapped_column(Boolean)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"
    name: Mapped[str] = mapped_column(String(64), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class AuthSession(Base):
    """One signed-in device. The access JWT carries its id as `sid`; the refresh token rotates."""

    __tablename__ = "auth_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), index=True)
    refresh_hash: Mapped[str] = mapped_column(String(64), unique=True)
    previous_hash: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True,
                                                      doc="Last rotated-out refresh hash, for reuse detection")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SduOAuthState(Base):
    """A started SDU sign-in: the PKCE verifier is encrypted, the browser nonce only hashed."""

    __tablename__ = "sdu_oauth_states"
    state: Mapped[str] = mapped_column(String(64), primary_key=True)
    encrypted_verifier: Mapped[str] = mapped_column(Text)
    nonce_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class SduSession(Base):
    """The student's SDU Platform access token, encrypted, tied to one BYTAN auth session."""

    __tablename__ = "sdu_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), index=True)
    auth_session_id: Mapped[str] = mapped_column(ForeignKey("auth_sessions.id", ondelete="CASCADE"), unique=True)
    encrypted_token: Mapped[str] = mapped_column(Text)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


DEFAULT_CHAT_TITLE = "New chat"


class ChatRow(Base):
    __tablename__ = "chats"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), index=True)
    isolated_plan: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    title: Mapped[str] = mapped_column(String(80), default=DEFAULT_CHAT_TITLE)
    meta: Mapped[str] = mapped_column(String(120), default="")
    variants: Mapped[list] = mapped_column(Json, default=list, doc="Latest Variant[] as dicts")
    saved: Mapped[dict | None] = mapped_column(Json, nullable=True, doc="SavedPlan as dict")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    messages: Mapped[list["MessageRow"]] = relationship(
        order_by="MessageRow.created_at", cascade="all, delete-orphan"
    )


class MessageRow(Base):
    __tablename__ = "messages"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    chat_id: Mapped[str] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(10))
    text: Mapped[str] = mapped_column(Text, default="")
    payload: Mapped[dict] = mapped_column(Json, default=dict, doc="{tools, cards, question}")
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    term_id: Mapped[str | None] = mapped_column(String(8), nullable=True, doc="The semester the message was about")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PlanRecord:
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    term_id: Mapped[str] = mapped_column(String(8), doc="'s' + curriculum semester, e.g. s5")
    demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    state: Mapped[dict] = mapped_column(Json, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SemesterPlanRow(PlanRecord, Base):
    """Legacy account-owned semester plan."""

    __tablename__ = "semester_plans"
    __table_args__ = (UniqueConstraint("account_id", "term_id", "demo", name="uq_semester_plans_account_term"),)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), index=True)


class ChatPlanRow(PlanRecord, Base):
    """One independent plan per chat and semester."""

    __tablename__ = "chat_plans"
    __table_args__ = (UniqueConstraint("chat_id", "term_id", "demo", name="uq_chat_plans_chat_term"),)
    chat_id: Mapped[str] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"))


class PlanHistoryRecord:
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    turn_id: Mapped[str] = mapped_column(String(64))
    version: Mapped[int] = mapped_column(Integer, doc="The plan's version before the step")
    state: Mapped[dict] = mapped_column(Json, default=dict)
    actor: Mapped[str] = mapped_column(String(10))
    summary: Mapped[list] = mapped_column(Json, default=list, doc="What the step did, one text per change")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class SemesterPlanHistoryRow(PlanHistoryRecord, Base):
    __tablename__ = "semester_plan_history"
    plan_id: Mapped[str] = mapped_column(ForeignKey("semester_plans.id", ondelete="CASCADE"), index=True)


class ChatPlanHistoryRow(PlanHistoryRecord, Base):
    __tablename__ = "chat_plan_history"
    plan_id: Mapped[str] = mapped_column(ForeignKey("chat_plans.id", ondelete="CASCADE"), index=True)


assert_local_db(settings().db_url, test=settings().env == "test")
engine = create_engine(settings().db_url, pool_pre_ping=True)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    with SessionLocal() as db:
        yield db
