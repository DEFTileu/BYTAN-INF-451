"""BYTAN-32 add owned chat history and recoverable turn claims."""

import sqlalchemy as sa

from alembic import op

revision = "a7d9f1b3c5e8"
down_revision = "f6c8e0a2b4d7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conversations = op.create_table(
        "assistant_conversations",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "account_id",
            sa.String(32),
            sa.ForeignKey("accounts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("data_source", sa.String(16), nullable=False),
        sa.Column(
            "draft_id",
            sa.String(32),
            sa.ForeignKey("assistant_drafts.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("active_turn_id", sa.String(32)),
        sa.Column("target_codes", sa.JSON(), nullable=False),
        sa.Column("preferences", sa.JSON(), nullable=False),
        sa.Column("context_draft_preferences", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_assistant_conversations_account_id", "assistant_conversations", ["account_id"]
    )
    op.create_table(
        "assistant_turns",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "conversation_id",
            sa.String(32),
            sa.ForeignKey("assistant_conversations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("request_id", sa.String(36), nullable=False),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("result", sa.JSON()),
        sa.Column("error", sa.JSON()),
        sa.Column("http_status", sa.Integer()),
        sa.Column("draft_revision", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("claim_id", sa.String(32), nullable=False),
        sa.UniqueConstraint("conversation_id", "request_id", name="uq_assistant_turn_request"),
        sa.UniqueConstraint("conversation_id", "sequence", name="uq_assistant_turn_sequence"),
    )
    op.create_index("ix_assistant_turns_conversation_id", "assistant_turns", ["conversation_id"])

    drafts = sa.table(
        "assistant_drafts",
        sa.column("id", sa.String(32)),
        sa.column("account_id", sa.String(32)),
        sa.column("data_source", sa.String(16)),
        sa.column("title", sa.String(100)),
        sa.column("preferences", sa.JSON()),
        sa.column("revision", sa.Integer()),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    op.get_bind().execute(
        conversations.insert().from_select(
            [
                "id",
                "account_id",
                "data_source",
                "draft_id",
                "title",
                "revision",
                "active_turn_id",
                "target_codes",
                "preferences",
                "context_draft_preferences",
                "updated_at",
            ],
            sa.select(
                drafts.c.id,
                drafts.c.account_id,
                drafts.c.data_source,
                drafts.c.id,
                drafts.c.title,
                sa.literal(1),
                sa.literal(None),
                sa.literal([], type_=sa.JSON()),
                drafts.c.preferences,
                drafts.c.preferences,
                drafts.c.updated_at,
            ),
        )
    )


def downgrade() -> None:
    op.drop_table("assistant_turns")
    op.drop_table("assistant_conversations")
