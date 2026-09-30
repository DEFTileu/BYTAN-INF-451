"""BYTAN-27 add preferences table

Adds a preferences table to store student timetable preferences (earliest start, latest end,
preferred free days, preferred instructors, max credits). One-to-one relationship per student.

Preferred free days and instructors are stored as comma-separated strings to avoid JSON columns.
All fields are nullable or have sensible defaults, so adding this table to an existing database
with students already saved is safe.

Reversible: upgrade creates, downgrade drops the table only.

Revision ID: 2c3d4a5b6c7e
Revises: 19ee7fef1a6b
Create Date: 2026-09-30 16:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '2c3d4a5b6c7e'
down_revision: Union[str, None] = '19ee7fef1a6b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'preferences',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('student_id', sa.String(length=64), nullable=False),
        sa.Column('earliest_start', sa.Time(), nullable=True),
        sa.Column('latest_end', sa.Time(), nullable=True),
        sa.Column('preferred_free_days', sa.String(length=64), nullable=False, server_default=''),
        sa.Column('preferred_instructors', sa.String(length=255), nullable=False, server_default=''),
        sa.Column('max_credits', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['student_id'], ['students.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_preferences_student_id'), 'preferences', ['student_id'], unique=True)


def downgrade() -> None:
    op.drop_index(op.f('ix_preferences_student_id'), table_name='preferences')
    op.drop_table('preferences')
