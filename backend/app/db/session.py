"""Database engine and session factory.

Only the stories that write need this — accounts, the registration cart, advisor review. Reads run
from ``fixtures/synthetic/`` by default, which is why a fresh clone works with no database.
"""

from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

_settings = get_settings()

engine = create_engine(_settings.database_url, pool_pre_ping=True, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


def get_session() -> Iterator[Session]:
    """FastAPI dependency. One session per request, always closed."""

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
