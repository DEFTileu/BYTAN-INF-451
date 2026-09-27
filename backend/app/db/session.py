"""Database engine and session factory.

Only the write-side stories need this; reads run from ``fixtures/synthetic/`` by default.
"""

from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

_settings = get_settings()

#: ``hide_parameters``: SQLAlchemy otherwise appends every bound parameter to its exception messages
#: and to SQL logging (``[parameters: (...)]``). The ``accounts`` queries bind the email on every
#: login and registration and the password hash on every insert, so one database hiccup would copy
#: them into a traceback, a server log or a CLI's stderr (CLAUDE.md §11). The SQL text itself is
#: kept, which is what debugging needs; the values are the part that must not travel. Behaviour is
#: otherwise unchanged — it affects only how errors and logs render.
engine = create_engine(
    _settings.database_url, pool_pre_ping=True, future=True, hide_parameters=True
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


def get_session() -> Iterator[Session]:
    """One session per request, always closed."""

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
