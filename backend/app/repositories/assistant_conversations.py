"""Scoped chat persistence with atomic turn admission and completed-result replay."""

from __future__ import annotations

import uuid
from datetime import timedelta, timezone
from typing import Callable, Optional

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.models.assistant_conversation import (
    AssistantConversationModel as Conversation,
)
from app.models.assistant_conversation import (
    AssistantTurnModel as Turn,
)
from app.models.assistant_conversation import (
    utcnow,
)
from app.schemas.assistant_conversations import AssistantTurnRequest

# A crashed worker must not hold a chat forever. This is a processing lease, not data retention.
TURN_LEASE = timedelta(minutes=10)


def expired(turn: Turn) -> bool:
    started = turn.started_at.replace(tzinfo=timezone.utc)
    return turn.status == "pending" and utcnow() - started >= TURN_LEASE


class AssistantConversationRepository:
    def __init__(self, session: Session, account_id: str, data_source: str):
        self.session = session
        self.account_id = account_id
        self.data_source = data_source

    def _scope(self, *, include_deleted: bool = False):
        scope = (
            Conversation.account_id == self.account_id,
            Conversation.data_source == self.data_source,
        )
        return scope if include_deleted else (*scope, Conversation.deleted_at.is_(None))

    def get(self, conversation_id: str, *, include_deleted: bool = False) -> Conversation:
        row = self.session.scalar(
            select(Conversation)
            .where(
                *self._scope(include_deleted=include_deleted), Conversation.id == conversation_id
            )
            .execution_options(populate_existing=True)
        )
        if row is None:
            raise NotFoundError("No chat with this id.")
        return row

    def list(self, offset: int, limit: int) -> list[Conversation]:
        return list(
            self.session.scalars(
                select(Conversation)
                .where(*self._scope())
                .order_by(Conversation.updated_at.desc(), Conversation.id)
                .offset(offset)
                .limit(limit + 1)
            )
        )

    def list_deleted(self, offset: int, limit: int) -> list[Conversation]:
        return list(
            self.session.scalars(
                select(Conversation)
                .where(*self._scope(include_deleted=True), Conversation.deleted_at.is_not(None))
                .order_by(Conversation.deleted_at.desc(), Conversation.id)
                .offset(offset)
                .limit(limit + 1)
            )
        )

    def create(self, draft_id: str, title: str) -> Conversation:
        existing = self.session.scalar(
            select(Conversation)
            .where(*self._scope(include_deleted=True), Conversation.draft_id == draft_id)
            .execution_options(populate_existing=True)
        )
        if existing is not None:
            if existing.deleted_at is None:
                return existing
            self.delete(existing.id)
        row = Conversation(
            id=uuid.uuid4().hex,
            account_id=self.account_id,
            data_source=self.data_source,
            draft_id=draft_id,
            title=title,
        )
        self.session.add(row)
        try:
            self.session.commit()
        except IntegrityError:
            self.session.rollback()
            existing = self.session.scalar(
                select(Conversation)
                .where(*self._scope(include_deleted=True), Conversation.draft_id == draft_id)
                .execution_options(populate_existing=True)
            )
            if existing is None:
                raise
            if existing.deleted_at is not None:
                self.delete(existing.id)
                return self.create(draft_id, title)
            return existing
        return self.get(row.id)

    def turns(self, conversation_id: str, before: Optional[int], limit: int) -> list[Turn]:
        self.get(conversation_id)
        query = select(Turn).where(Turn.conversation_id == conversation_id)
        if before is not None:
            query = query.where(Turn.sequence < before)
        return list(
            self.session.scalars(
                query.order_by(Turn.sequence.desc())
                .limit(limit + 1)
                .execution_options(populate_existing=True)
            )
        )

    def latest_result(self, conversation_id: str) -> Optional[dict]:
        return self.session.scalar(
            select(Turn.result)
            .join(Conversation, Conversation.id == Turn.conversation_id)
            .where(
                *self._scope(), Turn.conversation_id == conversation_id, Turn.status == "completed"
            )
            .order_by(Turn.sequence.desc())
            .limit(1)
        )

    def begin(
        self,
        conversation_id: str,
        payload: AssistantTurnRequest,
        draft_revision: int,
        before_admit: Optional[Callable[[], None]] = None,
    ) -> tuple[Turn, Optional[str]]:
        conversation = self.get(conversation_id)
        existing = self.session.scalar(
            select(Turn).where(
                Turn.conversation_id == conversation_id, Turn.request_id == str(payload.request_id)
            )
        )
        if existing is not None:
            if existing.message != payload.message:
                raise ConflictError("This request id belongs to a different message.")
            if existing.status == "completed":
                return existing, None
            latest = self.session.scalar(
                select(Turn.sequence)
                .where(Turn.conversation_id == conversation_id)
                .order_by(Turn.sequence.desc())
                .limit(1)
            )
            if latest != existing.sequence:
                raise ConflictError("A newer message exists. Send this as a new message.")
        if conversation.revision != payload.revision:
            raise ConflictError(
                "This chat changed. Reload its history before sending.",
                details={"reason": "stale_revision"},
            )
        active = (
            self.session.scalar(
                select(Turn).where(
                    Turn.conversation_id == conversation_id,
                    Turn.claim_id == conversation.active_turn_id,
                )
            )
            if conversation.active_turn_id
            else None
        )
        if active is not None and not expired(active):
            raise ConflictError(
                "This chat is still processing a message. Reload its history.",
                details={"reason": "turn_pending"},
            )
        if before_admit is not None:
            before_admit()
        claim = uuid.uuid4().hex
        accepted = self.session.execute(
            update(Conversation)
            .where(
                *self._scope(),
                Conversation.id == conversation_id,
                Conversation.revision == payload.revision,
                Conversation.active_turn_id == conversation.active_turn_id,
            )
            .values(revision=payload.revision + 1, active_turn_id=claim, updated_at=utcnow())
            .execution_options(synchronize_session=False)
        )
        if accepted.rowcount != 1:
            self.session.rollback()
            raise ConflictError(
                "This chat changed. Reload its history before sending.",
                details={"reason": "stale_revision"},
            )
        if active is not None:
            active.status = "interrupted"
        if existing is None:
            existing = Turn(
                id=uuid.uuid4().hex,
                conversation_id=conversation_id,
                request_id=str(payload.request_id),
                sequence=payload.revision + 1,
                message=payload.message,
                status="pending",
                draft_revision=draft_revision,
                claim_id=claim,
            )
            self.session.add(existing)
        else:
            existing.status = "pending"
            existing.started_at = utcnow()
            existing.draft_revision = draft_revision
            existing.error = None
            existing.http_status = None
            existing.claim_id = claim
        self.session.commit()
        self.session.refresh(existing)
        return existing, claim

    def finish(
        self,
        turn: Turn,
        claim: str,
        *,
        result: Optional[dict] = None,
        error: Optional[dict] = None,
        http_status: Optional[int] = None,
        interrupted: bool = False,
        context: Optional[dict] = None,
    ) -> bool:
        values = {"active_turn_id": None, "updated_at": utcnow(), **(context or {})}
        accepted = self.session.execute(
            update(Conversation)
            .where(
                *self._scope(),
                Conversation.id == turn.conversation_id,
                Conversation.active_turn_id == claim,
            )
            .values(**values)
            .execution_options(synchronize_session=False)
        )
        if accepted.rowcount != 1:
            self.session.rollback()
            return False
        self.session.execute(
            update(Turn)
            .where(Turn.id == turn.id, Turn.claim_id == claim)
            .values(
                status="interrupted" if interrupted else "failed" if error else "completed",
                result=result,
                error=error,
                http_status=http_status,
            )
            .execution_options(synchronize_session=False)
        )
        self.session.commit()
        return True

    def delete(self, conversation_id: str) -> None:
        self.get(conversation_id, include_deleted=True)
        self.session.execute(
            delete(Turn)
            .where(Turn.conversation_id == conversation_id)
            .execution_options(synchronize_session=False)
        )
        deleted = self.session.execute(
            delete(Conversation)
            .where(*self._scope(include_deleted=True), Conversation.id == conversation_id)
            .execution_options(synchronize_session=False)
        )
        if deleted.rowcount != 1:
            self.session.rollback()
            raise NotFoundError("No chat with this id.")
        self.session.commit()

    def update(self, conversation_id: str, revision: int, title: str) -> Conversation:
        self.get(conversation_id)
        updated = self.session.execute(
            update(Conversation)
            .where(
                *self._scope(),
                Conversation.id == conversation_id,
                Conversation.revision == revision,
            )
            .values(title=title, revision=revision + 1, updated_at=utcnow())
            .execution_options(synchronize_session=False)
        )
        if updated.rowcount != 1:
            self.session.rollback()
            raise ConflictError(
                "This chat changed. Reload its history before renaming.",
                details={"reason": "stale_revision"},
            )
        self.session.commit()
        return self.get(conversation_id)

    def restore(self, conversation_id: str) -> Conversation:
        self.get(conversation_id, include_deleted=True)
        self.session.execute(
            update(Conversation)
            .where(
                *self._scope(include_deleted=True),
                Conversation.id == conversation_id,
                Conversation.deleted_at.is_not(None),
            )
            .values(deleted_at=None, revision=Conversation.revision + 1)
            .execution_options(synchronize_session=False)
        )
        self.session.commit()
        return self.get(conversation_id)
