"""SQLAlchemy declarative base.

Every model must be imported before ``Base.metadata`` is used, or Alembic autogenerate will
happily propose dropping the tables it cannot see. ``app.models`` does that importing.
"""

from __future__ import annotations

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
