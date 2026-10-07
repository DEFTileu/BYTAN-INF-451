"""BYTAN-32 add account-owned assistant plan drafts.

Revision ID: f6c8e0a2b4d7
Revises: e5b7d9f1a3c6
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'f6c8e0a2b4d7'
down_revision: Union[str, None] = 'e5b7d9f1a3c6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('assistant_drafts',
        sa.Column('id', sa.String(length=32), nullable=False),
        sa.Column('account_id', sa.String(length=32), nullable=False),
        sa.Column('data_source', sa.String(length=16), nullable=False),
        sa.Column('title', sa.String(length=100), nullable=False),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.Column('course_codes', sa.JSON(), nullable=False),
        sa.Column('section_ids', sa.JSON(), nullable=False),
        sa.Column('section_courses', sa.JSON(), nullable=False),
        sa.Column('preferences', sa.JSON(), nullable=False),
        sa.Column('note', sa.Text(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_assistant_drafts_account_id', 'assistant_drafts', ['account_id'])


def downgrade() -> None:
    op.drop_index('ix_assistant_drafts_account_id', table_name='assistant_drafts')
    op.drop_table('assistant_drafts')
