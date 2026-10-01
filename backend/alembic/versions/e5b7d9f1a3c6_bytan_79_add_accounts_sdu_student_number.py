"""BYTAN-79 add accounts.sdu_student_number

Revision ID: e5b7d9f1a3c6
Revises: d4a6c8e0b2f5
Create Date: 2026-10-01 16:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e5b7d9f1a3c6'
down_revision: Union[str, None] = 'd4a6c8e0b2f5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('accounts') as batch_op:
        batch_op.add_column(sa.Column('sdu_student_number', sa.String(length=32), nullable=True))
        batch_op.create_unique_constraint('uq_accounts_sdu_student_number', ['sdu_student_number'])

    accounts = sa.table(
        'accounts',
        sa.column('id', sa.String),
        sa.column('email', sa.String),
        sa.column('auth_method', sa.String),
        sa.column('sdu_student_number', sa.String),
    )
    bind = op.get_bind()
    rows = bind.execute(
        sa.select(accounts.c.id, accounts.c.email).where(accounts.c.auth_method == 'sdu')
    ).all()
    seen = set()
    for account_id, email in rows:
        number = email.partition('@')[0].strip().lower()[:32]
        if not number or number in seen:
            continue
        seen.add(number)
        bind.execute(
            accounts.update().where(accounts.c.id == account_id).values(sdu_student_number=number)
        )


def downgrade() -> None:
    with op.batch_alter_table('accounts') as batch_op:
        batch_op.drop_constraint('uq_accounts_sdu_student_number', type_='unique')
        batch_op.drop_column('sdu_student_number')
