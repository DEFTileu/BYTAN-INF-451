"""Which student a request is about — the one rule, used by every service that reads a student.

Profile, eligibility and recommendations all answer "for which student?". Until this module they
answered it separately: the profile learned to read the session's linked student (BYTAN-54) while
eligibility and recommendations kept reading the fixture's default student, so one signed-in
student saw their own programme on the profile and a stranger's transcript behind every verdict.
Now all three call :meth:`StudentResolver.resolve`, and there is no second copy of the rule to
drift.

The order, first match wins:

1. **An explicit ``student_id`` that the fixture knows** — a synthetic demo student. The parameter
   is a demo escape hatch, and it stays ahead of the session so a signed-in developer can still
   inspect a fixture student.
2. **An explicit ``student_id`` equal to the caller's own** ``account.student_id`` — the stored
   record. *Only* the owner: for an anonymous caller or a different account a stored handle gets
   the fixture's 404, byte-for-byte the one an unknown handle gets, so the response does not reveal
   that the record exists. A handle is not a credential — ``app.scripts.import_transcript`` prints
   them, and the HMAC behind them uses a secret that defaults to a placeholder in development.
   Because a foreign or unknown handle never reaches the database, the offline demo
   (``BYTAN_DATA_SOURCE=fixture``, no database) answers it with a 404, not a connection error.
3. **The session's linked student** (``accounts.student_id``) — the stored record, read in full
   from the database: programme, year *and* transcript.
4. **The fixture's default student** — the documented fallback for no session, or a session whose
   account has never saved its studies. It keeps the demo working with no database.

Cases 3 and 4 are all-or-nothing: a request is answered entirely from the linked student or
entirely from the fixture student, never a stored programme wearing fixture grades
(``app.repositories.students`` explains why). Fixture handles (``student-0001``) and derived ones
(``student-`` plus 16 hex characters, ``app.services.account.derive_student_id``) cannot collide,
so trying the fixture first in cases 1-2 is a lookup order, not a precedence rule.
"""

from __future__ import annotations

from typing import Optional

from app.core.errors import DataUnavailableError, NotFoundError
from app.domain.models import Student
from app.models.account import AccountModel, AuthMethod
from app.repositories.students import StudentRepository
from app.services.catalog import CatalogService


class StudentResolver:
    def __init__(
        self,
        catalog_service: Optional[CatalogService] = None,
        students: Optional[StudentRepository] = None,
    ) -> None:
        self.catalog = catalog_service or CatalogService()
        #: ``None`` where there is no database session (the AI tool registry, unit tests). Only
        #: cases 2 and 3 need it, and both need a signed-in account, which such a caller cannot
        #: supply — so the fixture paths keep working without it.
        self._students = students

    def resolve(
        self,
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
    ) -> Student:
        # SDU credentials select an SDU-backed CatalogService. Resolve its own student rather
        # than the fixture default; never mix live catalog data with synthetic transcript data.
        if account is not None and account.auth_method == AuthMethod.SDU.value:
            return self.catalog.student(student_id)
        stored_allowed = account is not None and account.auth_method != AuthMethod.SDU.value
        if student_id is not None:
            try:
                return self.catalog.student(student_id)
            except NotFoundError:
                owns_it = (
                    stored_allowed and account is not None and account.student_id == student_id
                )
                stored = self._stored(student_id) if owns_it else None
                if stored is None:
                    raise
                return stored

        linked_id = account.student_id if account is not None and stored_allowed else None
        if linked_id is not None:
            stored = self._stored(linked_id)
            if stored is None:
                # accounts.student_id is a FK with ON DELETE SET NULL, so this should be
                # unreachable. Say so rather than serving the fixture student under this account.
                raise NotFoundError(
                    "this account is linked to a student record that no longer exists"
                )
            return stored

        return self.catalog.student(None)

    def _stored(self, student_id: str) -> Optional[Student]:
        if self._students is None:
            raise DataUnavailableError(
                "the stored student records are not reachable from here (no database session)"
            )
        return self._students.get(student_id)
