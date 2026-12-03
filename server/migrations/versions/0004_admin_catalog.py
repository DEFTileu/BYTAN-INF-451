"""Persist BYTAN course overrides and registration window."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("course_overrides",
                    sa.Column("code", sa.String(), primary_key=True),
                    sa.Column("title", sa.String(200)),
                    sa.Column("credits", sa.Integer()))
    op.create_table("registration_window",
                    sa.Column("id", sa.Integer(), autoincrement=False, primary_key=True),
                    sa.Column("is_open", sa.Boolean(), nullable=False),
                    sa.CheckConstraint("id = 1", name="ck_registration_window_singleton"))


def downgrade() -> None:
    op.drop_table("registration_window")
    op.drop_table("course_overrides")
