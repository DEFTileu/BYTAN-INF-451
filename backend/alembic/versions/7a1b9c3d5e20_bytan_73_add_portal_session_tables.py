"""BYTAN-73 add portal session tables

Revision ID: 7a1b9c3d5e20
Revises: 2c3d4a5b6c7e
Create Date: 2026-09-30 18:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '7a1b9c3d5e20'
down_revision: Union[str, None] = '2c3d4a5b6c7e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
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


def downgrade() -> None:
    op.drop_table('portal_challenges')
    op.drop_table('portal_sessions')
