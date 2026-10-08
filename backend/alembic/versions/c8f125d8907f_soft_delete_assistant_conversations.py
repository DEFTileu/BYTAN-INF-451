"""soft delete assistant conversations

Revision ID: c8f125d8907f
Revises: a7d9f1b3c5e8
Create Date: 2026-10-08 12:33:56.346914
"""

import sqlalchemy as sa

from alembic import op

revision = "c8f125d8907f"
down_revision = "a7d9f1b3c5e8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "assistant_conversations",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("assistant_conversations", "deleted_at")
