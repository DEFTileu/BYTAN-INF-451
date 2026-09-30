"""BYTAN-49 add accounts auth_method

Autogenerate found the new column and the nullable ``password_hash`` but not the CHECK constraint,
so that is written by hand. ``batch_alter_table`` is needed because SQLite cannot alter a column's
nullability in place; on PostgreSQL it is plain ALTERs.

Existing rows all become ``local`` through the server default, which is correct: every account so
far registered with a password. ``downgrade`` restores NOT NULL on ``password_hash`` and therefore
fails if an ``sdu`` account with no hash exists; that is deliberate, since silently deleting or
fabricating a password for such an account would be worse. Both directions verified on SQLite.

Revision ID: ed1e7495bd59
Revises: 19ee7fef1a6b
Create Date: 2026-09-30 12:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'ed1e7495bd59'
down_revision: Union[str, None] = '19ee7fef1a6b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('accounts') as batch_op:
        batch_op.add_column(
            sa.Column(
                'auth_method',
                sa.String(length=16),
                server_default=sa.text("'local'"),
                nullable=False,
            )
        )
        batch_op.alter_column('password_hash', existing_type=sa.String(length=255), nullable=True)
        batch_op.create_check_constraint(
            'ck_accounts_auth_method', "auth_method IN ('local', 'sdu')"
        )


def downgrade() -> None:
    with op.batch_alter_table('accounts') as batch_op:
        batch_op.drop_constraint('ck_accounts_auth_method', type_='check')
        batch_op.alter_column('password_hash', existing_type=sa.String(length=255), nullable=False)
        batch_op.drop_column('auth_method')
