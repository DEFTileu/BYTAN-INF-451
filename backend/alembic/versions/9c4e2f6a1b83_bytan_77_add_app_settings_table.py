"""BYTAN-77 add app_settings table

Revision ID: 9c4e2f6a1b83
Revises: 7a1b9c3d5e20
Create Date: 2026-09-30 21:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '9c4e2f6a1b83'
down_revision: Union[str, None] = '7a1b9c3d5e20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'app_settings',
        sa.Column('key', sa.String(length=64), nullable=False),
        sa.Column('value', sa.String(length=255), nullable=False),
        sa.PrimaryKeyConstraint('key'),
    )


def downgrade() -> None:
    op.drop_table('app_settings')
