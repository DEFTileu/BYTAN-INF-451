"""Keep deleted chat history while allowing a fresh chat for the same plan.

Revision ID: 3c8d9e2f6a10
Revises: c8f125d8907f
"""

import uuid

import sqlalchemy as sa

from alembic import op

revision = "3c8d9e2f6a10"
down_revision = "c8f125d8907f"
branch_labels = None
depends_on = None

ACTIVE_DRAFT_INDEX = "uq_assistant_conversations_active_draft"
ANONYMOUS_UNIQUE_NAME = "uq_assistant_conversations_draft_id"
NAMING_CONVENTION = {"uq": "uq_%(table_name)s_%(column_0_name)s"}


def upgrade() -> None:
    bind = op.get_bind()
    old_unique = next(
        constraint
        for constraint in sa.inspect(bind).get_unique_constraints("assistant_conversations")
        if constraint["column_names"] == ["draft_id"]
    )
    with op.batch_alter_table(
        "assistant_conversations", naming_convention=NAMING_CONVENTION
    ) as batch:
        batch.drop_constraint(old_unique["name"] or ANONYMOUS_UNIQUE_NAME, type_="unique")
    op.create_index(
        ACTIVE_DRAFT_INDEX,
        "assistant_conversations",
        ["draft_id"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    bind = op.get_bind()
    op.drop_index(ACTIVE_DRAFT_INDEX, table_name="assistant_conversations")

    # The old schema permits only one chat per plan. Preserve every archived chat and turn by
    # giving duplicate archived chats a copy of their plan before restoring that constraint.
    metadata = sa.MetaData()
    conversations = sa.Table("assistant_conversations", metadata, autoload_with=bind)
    drafts = sa.Table("assistant_drafts", metadata, autoload_with=bind)
    rows = (
        bind.execute(
            sa.select(
                conversations.c.id, conversations.c.draft_id, conversations.c.deleted_at
            ).order_by(conversations.c.draft_id, conversations.c.id)
        )
        .mappings()
        .all()
    )
    by_draft: dict[str, list] = {}
    for row in rows:
        by_draft.setdefault(row["draft_id"], []).append(row)
    for draft_id, chats in by_draft.items():
        if len(chats) < 2:
            continue
        original = bind.execute(sa.select(drafts).where(drafts.c.id == draft_id)).mappings().one()
        keep = next((chat for chat in chats if chat["deleted_at"] is None), chats[0])
        for chat in chats:
            if chat["id"] == keep["id"]:
                continue
            copied_id = uuid.uuid4().hex
            bind.execute(drafts.insert().values({**original, "id": copied_id}))
            bind.execute(
                conversations.update()
                .where(conversations.c.id == chat["id"])
                .values(draft_id=copied_id)
            )
    with op.batch_alter_table("assistant_conversations") as batch:
        batch.create_unique_constraint(ANONYMOUS_UNIQUE_NAME, ["draft_id"])
