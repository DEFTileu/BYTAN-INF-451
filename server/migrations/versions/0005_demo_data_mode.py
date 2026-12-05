"""Persist admin feature flags and isolate demo-mode plans for SDU accounts."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "feature_flags",
        sa.Column("name", sa.String(64), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("semester_plans", sa.Column("demo", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.drop_constraint("uq_semester_plans_account_term", "semester_plans", type_="unique")
    op.create_unique_constraint("uq_semester_plans_account_term", "semester_plans", ["account_id", "term_id", "demo"])

    op.add_column("chat_plans", sa.Column("demo", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.drop_constraint("uq_chat_plans_chat_term", "chat_plans", type_="unique")
    op.create_unique_constraint("uq_chat_plans_chat_term", "chat_plans", ["chat_id", "term_id", "demo"])


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM chat_plans WHERE demo = true"))
    op.drop_constraint("uq_chat_plans_chat_term", "chat_plans", type_="unique")
    op.create_unique_constraint("uq_chat_plans_chat_term", "chat_plans", ["chat_id", "term_id"])
    op.drop_column("chat_plans", "demo")

    op.execute(sa.text("DELETE FROM semester_plans WHERE demo = true"))
    op.drop_constraint("uq_semester_plans_account_term", "semester_plans", type_="unique")
    op.create_unique_constraint("uq_semester_plans_account_term", "semester_plans", ["account_id", "term_id"])
    op.drop_column("semester_plans", "demo")

    op.drop_table("feature_flags")
