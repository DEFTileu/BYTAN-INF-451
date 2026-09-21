"""SQLAlchemy declarative base.

``app.models`` imports every model, without which Alembic autogenerate proposes dropping the
tables it cannot see.
"""

from __future__ import annotations

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
