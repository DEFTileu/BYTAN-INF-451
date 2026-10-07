"""Account and data-mode scoped persistence, with atomic revision checks."""

from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.models.assistant_draft import AssistantDraftModel


class AssistantDraftRepository:
    def __init__(self, session: Session, account_id: str, data_source: str):
        self.session = session
        self.account_id = account_id
        self.data_source = data_source

    def _scope(self):
        return (
            AssistantDraftModel.account_id == self.account_id,
            AssistantDraftModel.data_source == self.data_source,
        )

    def list(self) -> list[AssistantDraftModel]:
        return list(
            self.session.scalars(
                select(AssistantDraftModel)
                .where(*self._scope())
                .order_by(AssistantDraftModel.updated_at.desc(), AssistantDraftModel.id)
            )
        )

    def get(self, draft_id: str) -> AssistantDraftModel:
        row = self.session.scalar(
            select(AssistantDraftModel)
            .where(*self._scope(), AssistantDraftModel.id == draft_id)
            .execution_options(populate_existing=True)
        )
        if row is None:
            raise NotFoundError("No saved plan with this id.")
        return row

    def create(self, values: dict) -> AssistantDraftModel:
        row = AssistantDraftModel(
            account_id=self.account_id, data_source=self.data_source, **values
        )
        self.session.add(row)
        self.session.commit()
        self.session.refresh(row)
        return row

    def update(self, draft_id: str, revision: int, values: dict) -> AssistantDraftModel:
        self.get(draft_id)
        result = self.session.execute(
            update(AssistantDraftModel)
            .where(
                *self._scope(),
                AssistantDraftModel.id == draft_id,
                AssistantDraftModel.revision == revision,
            )
            .values(**values, revision=revision + 1)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            self.session.rollback()
            raise ConflictError(
                "This plan changed in another request. Reload it before saving.",
                details={"reason": "stale_revision"},
            )
        self.session.commit()
        return self.get(draft_id)
