"""Store timetable preferences against the account instead of the student row.

SDU accounts have no local student row, so they could not save /account/preferences.

Revision ID: a1b2c3d4e5f6
Revises: 3c8d9e2f6a10
"""

import sqlalchemy as sa

from alembic import op

revision = "a1b2c3d4e5f6"
down_revision = "3c8d9e2f6a10"
branch_labels = None
depends_on = None

_COLUMNS = "earliest_start, latest_end, preferred_free_days, preferred_instructors, max_credits"


def upgrade() -> None:
    op.create_table(
        "account_preferences",
        sa.Column("account_id", sa.String(length=32), nullable=False),
        sa.Column("earliest_start", sa.Time(), nullable=True),
        sa.Column("latest_end", sa.Time(), nullable=True),
        sa.Column("preferred_free_days", sa.JSON(), nullable=False),
        sa.Column("preferred_instructors", sa.JSON(), nullable=False),
        sa.Column("max_credits", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("account_id"),
    )
    op.execute(
        f"INSERT INTO account_preferences (account_id, {_COLUMNS}) "
        "SELECT a.id, "
        + ", ".join(f"p.{c.strip()}" for c in _COLUMNS.split(","))
        + " FROM preferences p JOIN accounts a ON a.student_id = p.student_id"
    )
    op.drop_index("ix_preferences_student_id", table_name="preferences")
    op.drop_table("preferences")


def downgrade() -> None:
    op.create_table(
        "preferences",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("student_id", sa.String(length=64), nullable=False),
        sa.Column("earliest_start", sa.Time(), nullable=True),
        sa.Column("latest_end", sa.Time(), nullable=True),
        sa.Column("preferred_free_days", sa.JSON(), nullable=False),
        sa.Column("preferred_instructors", sa.JSON(), nullable=False),
        sa.Column("max_credits", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["student_id"], ["students.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_preferences_student_id", "preferences", ["student_id"], unique=True)
    # Only accounts that have a student row can be represented in the old shape.
    op.execute(
        f"INSERT INTO preferences (student_id, {_COLUMNS}) "
        "SELECT a.student_id, "
        + ", ".join(f"p.{c.strip()}" for c in _COLUMNS.split(","))
        + " FROM account_preferences p JOIN accounts a ON a.id = p.account_id "
        "WHERE a.student_id IS NOT NULL"
    )
    op.drop_table("account_preferences")
