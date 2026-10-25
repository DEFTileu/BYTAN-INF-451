"""Add the revoked_sessions denylist so logout invalidates a session cookie.

Revision ID: a7d3f1c9e2b4
Revises: 3c8d9e2f6a10
"""

import sqlalchemy as sa

from alembic import op

revision = "a7d3f1c9e2b4"
down_revision = "3c8d9e2f6a10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "revoked_sessions",
        sa.Column("session_id", sa.String(length=32), nullable=False),
        sa.Column("account_id", sa.String(length=32), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("session_id"),
    )
    op.create_index("ix_revoked_sessions_account_id", "revoked_sessions", ["account_id"])
    op.create_index("ix_revoked_sessions_expires_at", "revoked_sessions", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_revoked_sessions_expires_at", table_name="revoked_sessions")
    op.drop_index("ix_revoked_sessions_account_id", table_name="revoked_sessions")
    op.drop_table("revoked_sessions")
