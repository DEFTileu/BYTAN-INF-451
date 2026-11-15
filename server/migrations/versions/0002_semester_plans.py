"""semester plans, their history, messages.term_id, accounts.demo_version

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None

JSON = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql')


def upgrade() -> None:
    op.add_column('accounts', sa.Column('demo_version', sa.Integer(), server_default='0', nullable=False))
    op.add_column('messages', sa.Column('term_id', sa.String(length=8), nullable=True))
    op.create_table('semester_plans',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('account_id', sa.String(length=32), nullable=False),
    sa.Column('term_id', sa.String(length=8), nullable=False),
    sa.Column('state', JSON, nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('account_id', 'term_id', name='uq_semester_plans_account_term')
    )
    op.create_index(op.f('ix_semester_plans_account_id'), 'semester_plans', ['account_id'], unique=False)
    op.create_table('semester_plan_history',
    sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('plan_id', sa.String(length=32), nullable=False),
    sa.Column('turn_id', sa.String(length=64), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('state', JSON, nullable=False),
    sa.Column('actor', sa.String(length=10), nullable=False),
    sa.Column('summary', JSON, nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['plan_id'], ['semester_plans.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_semester_plan_history_plan_id'), 'semester_plan_history', ['plan_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_semester_plan_history_plan_id'), table_name='semester_plan_history')
    op.drop_table('semester_plan_history')
    op.drop_index(op.f('ix_semester_plans_account_id'), table_name='semester_plans')
    op.drop_table('semester_plans')
    op.drop_column('messages', 'term_id')
    op.drop_column('accounts', 'demo_version')
