"""Account settings use cases (BYTAN-54).

Three changes a signed-in student can make: their name, their login email, and the programme/year
that make up their academic standing. The transaction for each lives here, not in
the route.

**Why the current password guards the email.** A session cookie proves "this browser was logged in
at some point". Changing the email changes *who can log in from now on* — an attacker with a
borrowed session who can do it has taken the account permanently, not just for the life of the
cookie. Re-asking for the password makes that a two-factor step in practice. A name, or a
programme and year, are not that: getting them wrong is an annoyance the student can
undo, so demanding a password there would train them to type it for nothing.

**Known gap, deliberately not closed here.** Sessions are stateless signed JWTs
(``app.core.session``) keyed on the account id, so a credential change cannot revoke cookies already
issued — there is no server-side session record to delete. Revoking them needs either a token
version column on ``accounts`` or a session table; both are a separate story, and pretending
otherwise in a docstring would be worse than saying so.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.email import normalize_sdu_email
from app.core.errors import (
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
    NotFoundError,
    SduManagedProfileError,
)
from app.core.security import verify_password
from app.domain.models import Preferences, Weekday
from app.models.account import AccountModel, AuthMethod
from app.models.student import PreferenceModel, StudentModel
from app.repositories.sdu.anonymize import anonymize_student_id
from app.repositories.students import StudentRepository
from app.services.auth import INVALID_CREDENTIALS_MESSAGE
from app.services.students import StudentResolver

#: Domain separator for the handle derivation below, so "the account whose id is X" and any other
#: reference ever passed to ``anonymize_student_id`` (an SDU email, a portal username — see that
#: module) cannot collide by being the same string.
_ACCOUNT_REFERENCE_PREFIX = "account:"


def derive_student_id(account_id: str) -> str:
    """The pseudonymous student handle for ``account_id``.

    Keyed off the account id — never the email. The email is the one identifying value BYTAN
    stores, and a handle derived from it would be a second, quieter copy of it in a column whose
    whole point is that it carries no identity (``app.models.student``). The account id is already
    an opaque random value, so this adds nothing recoverable.

    Derivation goes through ``app.repositories.sdu.anonymize`` rather than a second scheme, which
    means a handle minted here and a handle minted by an SDU export share one implementation, one
    HMAC key and one format. It is deterministic, so calling this twice for the same account
    re-finds the same student row instead of orphaning the first one.

    Same scheme, different input: this handle never equals the one an SDU export carries (that is
    keyed on the SDU reference). ``app.scripts.import_transcript --account`` is what writes an
    export's transcript under *this* handle.
    """

    return anonymize_student_id(f"{_ACCOUNT_REFERENCE_PREFIX}{account_id}")


@dataclass(frozen=True)
class StudiesReading:
    program: Optional[str]
    year: int
    credit_limit: Optional[int]
    editable: bool
    credit_limit_known: bool = True


class AccountSettingsService:
    """Orchestrates the settings screen's writes."""

    def __init__(self, session: Session, students: Optional[StudentRepository] = None) -> None:
        self._session = session
        self._students = students or StudentRepository(session)

    # --- guards ---------------------------------------------------------------------------

    def _require_current_password(self, account: AccountModel, current_password: str) -> None:
        """Raise the same ``invalid_credentials`` login raises, with the same message.

        The message is imported, not re-typed: two hand-written copies of "the generic one" drift,
        and the moment they differ a client can tell a failed settings check from a failed login.
        """

        if account.password_hash is None or not verify_password(
            current_password, account.password_hash
        ):
            raise InvalidCredentialsError(INVALID_CREDENTIALS_MESSAGE)

    @staticmethod
    def _refuse_if_sdu(account: AccountModel) -> None:
        if account.auth_method == AuthMethod.SDU.value:
            raise SduManagedProfileError(
                "Name and studies come from SDU Platform for this account and cannot be edited."
            )

    # --- use cases ------------------------------------------------------------------------

    def update_name(
        self,
        account: AccountModel,
        *,
        first_name: Optional[str],
        last_name: Optional[str],
    ) -> AccountModel:
        """Replace both name fields. ``None`` clears one — see ``AccountNameUpdate``."""

        self._refuse_if_sdu(account)

        account.first_name = first_name
        account.last_name = last_name
        self._session.commit()
        self._session.refresh(account)
        return account

    def update_email(
        self, account: AccountModel, *, current_password: str, new_email: str
    ) -> AccountModel:
        """Change the login email, after checking the current password.

        The password is checked *first*, before the address is even validated: otherwise a caller
        with a stolen session but no password could still use the 400/409 responses to probe which
        addresses are taken.
        """

        self._require_current_password(account, current_password)
        normalized = normalize_sdu_email(new_email)

        if normalized == account.email:
            # Not an error, and not a no-op worth a special response: the student asked for a state
            # the account is already in.
            return account

        # Pre-check for the friendly error; the unique index on accounts.email is the real
        # guarantee, handled below — the same two-step AccountService.register uses.
        taken = self._session.execute(
            select(AccountModel.id).where(AccountModel.email == normalized)
        ).scalar_one_or_none()
        if taken is not None:
            raise EmailAlreadyRegisteredError(f"{normalized} is already registered")

        account.email = normalized
        try:
            self._session.commit()
        except IntegrityError as exc:
            self._session.rollback()
            raise EmailAlreadyRegisteredError(f"{normalized} is already registered") from exc

        self._session.refresh(account)
        return account

    def read_studies(
        self, account: AccountModel, resolver: StudentResolver
    ) -> Optional[StudiesReading]:
        """What the studies screen shows: SDU Platform's data, read-only, for an SDU account;
        otherwise the account's own saved studies (``None`` when it has none)."""

        if account.auth_method == AuthMethod.SDU.value:
            platform = resolver.resolve(account=account)
            return StudiesReading(
                platform.program,
                platform.year,
                platform.credit_limit,
                False,
                platform.credit_limit_known,
            )
        saved = self.get_studies(account)
        if saved is None:
            return None
        return StudiesReading(saved.program, saved.year, saved.credit_limit, True)

    def get_studies(self, account: AccountModel) -> Optional[StudentModel]:
        """The account's own saved studies, or ``None`` when it has never saved any.

        **Never falls back to the fixture.** ``app.services.profile`` does, because the profile is
        also the offline demo; this read prefills an *editable* form, and a new student must not
        be shown the demo student's programme and year as if they were their own. "Nothing saved
        yet" is a normal state, so it is ``None`` (a ``200`` with ``null``), not an error.

        Only ``account.student_id`` is consulted, so one account can never read another's record.
        """

        if account.student_id is None:
            return None

        student = self._students.get_model(account.student_id)
        if student is None:
            # accounts.student_id is a FK with ON DELETE SET NULL, so this should be unreachable.
            # Same answer as the profile read gives for the same inconsistency, rather than a
            # silent null that would invite the student to re-save over a broken link.
            raise NotFoundError("this account is linked to a student record that no longer exists")
        return student

    def save_studies(self, account: AccountModel, *, program: str, year: int) -> StudentModel:
        """Store the programme and year, creating and linking a student record if needed.

        This is the story that finally populates ``accounts.student_id``. The handle is derived
        deterministically (:func:`derive_student_id`), so:

        * first save — no row for that handle, so one is created and the account is linked to it;
        * every later save — the same handle re-finds the same row and updates it in place. No
          second student record is ever minted for one account, and nothing that already references
          ``students.id`` (a transcript, a registration cart) is orphaned.

        The student row and ``accounts.student_id`` are written in one transaction: an account
        pointing at a student that does not exist, or a student nothing points at, would both be
        states the profile read path has no sensible answer for.
        """

        self._refuse_if_sdu(account)
        student_id = account.student_id or derive_student_id(account.id)

        try:
            student = self.stage_studies(account, student_id, program=program, year=year)
            self._session.commit()
        except IntegrityError:
            # Two first saves for the same account raced (a double-submitted form, two tabs): both
            # saw no row and both inserted the same deterministic handle, and the primary key let
            # only one through. The row now exists, so roll back and apply this save as an update.
            # Retried once only — the second attempt cannot hit the same insert, and any other
            # integrity failure should surface rather than loop.
            self._session.rollback()
            student = self.stage_studies(account, student_id, program=program, year=year)
            self._session.commit()

        self._session.refresh(student)
        return student

    def stage_studies(
        self,
        account: AccountModel,
        student_id: Optional[str] = None,
        *,
        program: str,
        year: int,
    ) -> StudentModel:
        """Stage the create-or-update and the link in the session, **without committing**.

        :meth:`save_studies` commits it on its own. ``app.scripts.import_transcript --account``
        stages it inside the same transaction as the transcript it writes, so an import that fails
        halfway leaves no student record and no link behind — not a half-written account.
        """

        student_id = student_id or account.student_id or derive_student_id(account.id)
        student = self._students.get_model(student_id)
        if student is None:
            student = self._students.create(student_id, program=program, year=year)
        else:
            student.program = program
            student.year = year
        account.student_id = student_id
        return student

    def get_preferences(self, account: AccountModel) -> Optional[Preferences]:
        """Get the student's timetable preferences, or ``None`` if not set.

        Only accessed via ``account.student_id``, so one account can never read another's record.
        """

        if account.student_id is None:
            return None

        pref_model = self._session.execute(
            select(PreferenceModel).where(PreferenceModel.student_id == account.student_id)
        ).scalar_one_or_none()

        if pref_model is None:
            return None

        return Preferences(
            earliest_start=pref_model.earliest_start,
            latest_end=pref_model.latest_end,
            preferred_free_days=tuple(Weekday(d) for d in pref_model.preferred_free_days),
            preferred_instructors=tuple(pref_model.preferred_instructors),
            max_credits=pref_model.max_credits,
        )

    def save_preferences(self, account: AccountModel, preferences: Preferences) -> Preferences:
        """Create or update the student's timetable preferences.

        Returns the saved preferences as a domain model.
        """

        if account.student_id is None:
            raise NotFoundError("account has no linked student record")

        pref_model = self._session.execute(
            select(PreferenceModel).where(PreferenceModel.student_id == account.student_id)
        ).scalar_one_or_none()

        free_days = [d.value for d in preferences.preferred_free_days]
        instructors = list(preferences.preferred_instructors)

        if pref_model is None:
            pref_model = PreferenceModel(
                student_id=account.student_id,
                earliest_start=preferences.earliest_start,
                latest_end=preferences.latest_end,
                preferred_free_days=free_days,
                preferred_instructors=instructors,
                max_credits=preferences.max_credits,
            )
            self._session.add(pref_model)
        else:
            pref_model.earliest_start = preferences.earliest_start
            pref_model.latest_end = preferences.latest_end
            pref_model.preferred_free_days = free_days
            pref_model.preferred_instructors = instructors
            pref_model.max_credits = preferences.max_credits

        self._session.commit()
        self._session.refresh(pref_model)

        return preferences
