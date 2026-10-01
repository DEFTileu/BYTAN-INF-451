"""BYTAN-85 drop portal session tables

Revision ID: d4a6c8e0b2f5
Revises: b3f5d7a9c1e4
Create Date: 2026-10-01 14:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd4a6c8e0b2f5'
down_revision: Union[str, None] = 'b3f5d7a9c1e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table('portal_challenges')
    op.drop_table('portal_sessions')


def downgrade() -> None:
    op.create_table(
        'portal_sessions',
        sa.Column('id', sa.String(length=32), nullable=False),
        sa.Column('account_id', sa.String(length=32), nullable=False),
        sa.Column('encrypted_phpsessid', sa.Text(), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('account_id'),
    )
    op.create_table(
        'portal_challenges',
        sa.Column('id', sa.String(length=64), nullable=False),
        sa.Column('student_hash', sa.String(length=64), nullable=False),
        sa.Column('encrypted_phpsessid', sa.Text(), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
