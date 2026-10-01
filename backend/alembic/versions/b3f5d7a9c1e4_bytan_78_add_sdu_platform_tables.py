"""BYTAN-78 add SDU Platform OAuth state and token tables

Revision ID: b3f5d7a9c1e4
Revises: 9c4e2f6a1b83
Create Date: 2026-10-01 10:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b3f5d7a9c1e4'
down_revision: Union[str, None] = '9c4e2f6a1b83'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'sdu_platform_states',
        sa.Column('state', sa.String(length=64), nullable=False),
        sa.Column('encrypted_verifier', sa.Text(), nullable=False),
        sa.Column('nonce_hash', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('state'),
    )
    op.create_table(
        'sdu_platform_tokens',
        sa.Column('id', sa.String(length=32), nullable=False),
        sa.Column('account_id', sa.String(length=32), nullable=False),
        sa.Column('encrypted_token', sa.Text(), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('account_id'),
    )


def downgrade() -> None:
    op.drop_table('sdu_platform_tokens')
    op.drop_table('sdu_platform_states')
