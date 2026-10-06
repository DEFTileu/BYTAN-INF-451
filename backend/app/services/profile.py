"""Student profile use cases. Loads the student and the catalog, hands both to the domain.

Which student the profile is about is decided by ``app.services.students.StudentResolver`` — the
same rule eligibility and recommendations use, so the profile and every verdict computed next to it
are always about the same student. See that module for the order, the owner-only access control on
an explicit ``student_id``, and the documented fixture fallback.
"""

from __future__ import annotations

from typing import Optional

from app.domain.profile import StudentProgress, summarize_progress
from app.models.account import AccountModel
from app.services.students import StudentResolver


class ProfileService:
    def __init__(self, resolver: Optional[StudentResolver] = None) -> None:
        self._resolver = resolver or StudentResolver()

    def progress(
        self,
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
    ) -> StudentProgress:
        student = self._resolver.resolve(student_id=student_id, account=account)
        return summarize_progress(student, self._resolver.catalog.profile_catalog())
