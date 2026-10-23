"""Server-side session revocation.

Policy: logout revokes the session it presents and nothing else. Other sessions of the same
account (another browser, another device) stay valid until they expire or are logged out
themselves. There is no "log out everywhere" yet.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.session import SessionClaims
from app.models.revoked_session import RevokedSessionModel


class SessionService:
    def __init__(self, session: Session) -> None:
        self._session = session

    def is_revoked(self, session_id: str) -> bool:
        return self._session.get(RevokedSessionModel, session_id) is not None

    def revoke(self, claims: SessionClaims) -> None:
        """Revoke ``claims``' session. Repeating it is a no-op."""

        now = datetime.now(timezone.utc)
        # Rows past their token's expiry can never matter again; drop them as we go.
        self._session.execute(
            delete(RevokedSessionModel).where(RevokedSessionModel.expires_at < now)
        )
        if self._session.get(RevokedSessionModel, claims.session_id) is None:
            self._session.add(
                RevokedSessionModel(
                    session_id=claims.session_id,
                    account_id=claims.account_id,
                    expires_at=claims.expires_at,
                    revoked_at=now,
                )
            )
        try:
            self._session.commit()
        except IntegrityError:
            # A concurrent logout of the same cookie inserted the row first: already revoked.
            self._session.rollback()
