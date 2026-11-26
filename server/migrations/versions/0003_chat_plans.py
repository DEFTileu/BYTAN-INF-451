"""Allow semester plans owned by an individual chat.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.add_column("chats", sa.Column("isolated_plan", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "chat_plans",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column("chat_id", sa.String(length=32), sa.ForeignKey("chats.id", ondelete="CASCADE"), nullable=False),
        sa.Column("term_id", sa.String(length=8), nullable=False),
        sa.Column("state", JSON, nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("chat_id", "term_id", name="uq_chat_plans_chat_term"),
    )
    op.create_table(
        "chat_plan_history",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("plan_id", sa.String(length=32), sa.ForeignKey("chat_plans.id", ondelete="CASCADE"), nullable=False),
        sa.Column("turn_id", sa.String(length=64), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("state", JSON, nullable=False),
        sa.Column("actor", sa.String(length=10), nullable=False),
        sa.Column("summary", JSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_plan_history_plan_id", "chat_plan_history", ["plan_id"])


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM chats WHERE isolated_plan)")):
        raise RuntimeError("Cannot downgrade while isolated chats exist")
    op.drop_table("chat_plan_history")
    op.drop_table("chat_plans")
    op.drop_column("chats", "isolated_plan")
