"""AccountSettingsService — the use cases behind /api/v1/account.

The endpoint tests in ``tests/api/test_account.py`` cover the contract; these cover the two
decisions that are not visible from the outside: how the pseudonymous student handle is derived,
and that the account-to-student link is written in the same transaction as the student row.
"""

from __future__ import annotations

import pytest
from sqlalchemy.orm import sessionmaker

from app.core.errors import EmailAlreadyRegisteredError, InvalidCredentialsError, ValidationError
from app.core.security import verify_password
from app.models.student import StudentModel
from app.repositories.sdu.anonymize import anonymize_student_id
from app.services.account import AccountSettingsService, derive_student_id
from app.services.auth import AccountService


@pytest.fixture
def session_factory(test_db_engine):
    return sessionmaker(bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True)


def _account(session, email: str, password: str = "correct-horse"):
    return AccountService(session).register(email, password)


# --- the handle ---------------------------------------------------------------------------


def test_the_handle_is_derived_from_the_account_id_not_the_email():
    handle = derive_student_id("0123456789abcdef0123456789abcdef")

    assert handle.startswith("student-")
    assert "0123456789abcdef" not in handle


def test_the_handle_goes_through_the_existing_anonymize_scheme():
    """One scheme, one HMAC key, one format — not a second one invented here."""

    account_id = "0123456789abcdef0123456789abcdef"

    assert derive_student_id(account_id) == anonymize_student_id(f"account:{account_id}")


def test_the_handle_is_deterministic_but_account_specific():
    assert derive_student_id("aaaa") == derive_student_id("aaaa")
    assert derive_student_id("aaaa") != derive_student_id("bbbb")


def test_the_handle_fits_the_student_id_column():
    assert len(derive_student_id("a" * 32)) <= 64


# --- studies -----------------------------------------------------------------------------


def test_the_first_save_creates_and_links_a_student(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.studies.first@sdu.edu.kz")
        service = AccountSettingsService(session)

        student = service.save_studies(account, program="Computer Science", year=2)

        assert account.student_id == student.id == derive_student_id(account.id)
        assert (student.program, student.year) == ("Computer Science", 2)
        # credit_limit is academic policy, not a settings field: it keeps the column default.
        assert student.credit_limit == 21


def test_a_later_save_updates_the_same_row(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.studies.again@sdu.edu.kz")
        service = AccountSettingsService(session)

        first = service.save_studies(account, program="Computer Science", year=2)
        second = service.save_studies(account, program="Information Systems", year=3)

        assert first.id == second.id
        assert (second.program, second.year) == ("Information Systems", 3)
        rows = session.query(StudentModel).filter(StudentModel.id == first.id).count()
        assert rows == 1


def test_an_existing_student_row_is_adopted_rather_than_duplicated(session_factory):
    """The handle is deterministic, so a row left by an earlier transcript import for the same
    account is re-found instead of colliding on the primary key."""

    with session_factory() as session:
        account = _account(session, "svc.studies.adopt@sdu.edu.kz")
        handle = derive_student_id(account.id)
        session.add(StudentModel(id=handle, program="Stale", year=1, credit_limit=18))
        session.commit()

        student = AccountSettingsService(session).save_studies(
            account, program="Computer Science", year=4
        )

        assert student.id == handle
        assert (student.program, student.year) == ("Computer Science", 4)
        # An imported credit limit is not overwritten by a settings save.
        assert student.credit_limit == 18


def test_get_studies_is_none_for_an_unlinked_account(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.studies.get.none@sdu.edu.kz")

        assert AccountSettingsService(session).get_studies(account) is None


def test_get_studies_returns_the_linked_record(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.studies.get.linked@sdu.edu.kz")
        service = AccountSettingsService(session)
        saved = service.save_studies(account, program="Computer Science", year=2)

        assert service.get_studies(account).id == saved.id


def test_a_racing_first_save_becomes_an_update_not_a_500(session_factory):
    """S1: two first saves both see no row; the loser's insert hits the primary key. Simulated by
    a repository that reports "no row" once while the winner's row already exists."""

    from app.repositories.students import StudentRepository

    with session_factory() as session:
        account = _account(session, "svc.studies.race@sdu.edu.kz")
        handle = derive_student_id(account.id)
        with session_factory() as winner:
            winner.add(StudentModel(id=handle, program="Winner", year=1))
            winner.commit()

        class StaleOnce(StudentRepository):
            calls = 0

            def get_model(self, student_id):
                StaleOnce.calls += 1
                return None if StaleOnce.calls == 1 else super().get_model(student_id)

        student = AccountSettingsService(session, students=StaleOnce(session)).save_studies(
            account, program="Loser", year=3
        )

        assert student.id == handle
        assert (student.program, student.year) == ("Loser", 3)
        assert account.student_id == handle
        assert session.query(StudentModel).filter(StudentModel.id == handle).count() == 1


# --- guards ------------------------------------------------------------------------------


def test_a_wrong_current_password_blocks_an_email_change(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.email.guard@sdu.edu.kz")

        with pytest.raises(InvalidCredentialsError):
            AccountSettingsService(session).update_email(
                account, current_password="nope", new_email="svc.email.new@sdu.edu.kz"
            )


def test_a_wrong_current_password_blocks_a_password_change(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.password.guard@sdu.edu.kz")
        original_hash = account.password_hash

        with pytest.raises(InvalidCredentialsError):
            AccountSettingsService(session).update_password(
                account, current_password="nope", new_password="a-brand-new-password"
            )

        assert account.password_hash == original_hash


def test_a_password_change_stores_a_hash_not_the_password(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.password.hash@sdu.edu.kz")

        AccountSettingsService(session).update_password(
            account, current_password="correct-horse", new_password="a-brand-new-password"
        )

        assert account.password_hash != "a-brand-new-password"
        assert verify_password("a-brand-new-password", account.password_hash)


def test_a_non_sdu_email_is_refused_by_the_service(session_factory):
    with session_factory() as session:
        account = _account(session, "svc.email.nonsdu@sdu.edu.kz")

        with pytest.raises(ValidationError):
            AccountSettingsService(session).update_email(
                account, current_password="correct-horse", new_email="someone@gmail.com"
            )


def test_a_taken_email_is_refused_by_the_service(session_factory):
    with session_factory() as session:
        _account(session, "svc.email.taken@sdu.edu.kz")
        mover = _account(session, "svc.email.mover@sdu.edu.kz")

        with pytest.raises(EmailAlreadyRegisteredError):
            AccountSettingsService(session).update_email(
                mover, current_password="correct-horse", new_email="svc.email.taken@sdu.edu.kz"
            )


# --- preferences ---------------------------------------------------------------


def test_preferences_are_none_before_being_set(session_factory):
    from app.domain.models import Preferences

    with session_factory() as session:
        account = _account(session, "svc.pref.empty@sdu.edu.kz")
        service = AccountSettingsService(session)
        service.save_studies(account, program="CS", year=2)

        prefs = service.get_preferences(account)

        assert prefs is None


def test_preferences_are_saved_and_retrieved(session_factory):
    from datetime import time
    from app.domain.models import Preferences, Weekday

    with session_factory() as session:
        account = _account(session, "svc.pref.save@sdu.edu.kz")
        service = AccountSettingsService(session)
        service.save_studies(account, program="CS", year=2)

        prefs_to_save = Preferences(
            earliest_start=time(8, 0),
            latest_end=time(17, 0),
            preferred_free_days=(Weekday.MONDAY, Weekday.FRIDAY),
            preferred_instructors=("Dr. Smith", "Prof. Jones"),
            max_credits=18,
        )

        saved = service.save_preferences(account, prefs_to_save)

        assert saved.earliest_start == time(8, 0)
        assert saved.latest_end == time(17, 0)
        assert saved.preferred_free_days == (Weekday.MONDAY, Weekday.FRIDAY)
        assert saved.preferred_instructors == ("Dr. Smith", "Prof. Jones")
        assert saved.max_credits == 18


def test_preferences_are_updated_not_duplicated(session_factory):
    from datetime import time
    from app.domain.models import Preferences, Weekday
    from app.models.student import PreferenceModel

    with session_factory() as session:
        account = _account(session, "svc.pref.update@sdu.edu.kz")
        service = AccountSettingsService(session)
        service.save_studies(account, program="CS", year=2)

        prefs1 = Preferences(
            earliest_start=time(8, 0),
            latest_end=None,
            preferred_free_days=(),
            preferred_instructors=(),
            max_credits=None,
        )
        service.save_preferences(account, prefs1)

        prefs2 = Preferences(
            earliest_start=time(9, 0),
            latest_end=time(16, 0),
            preferred_free_days=(Weekday.WEDNESDAY,),
            preferred_instructors=(),
            max_credits=20,
        )
        service.save_preferences(account, prefs2)

        count = session.query(PreferenceModel).filter(
            PreferenceModel.student_id == account.student_id
        ).count()
        assert count == 1

        retrieved = service.get_preferences(account)
        assert retrieved.earliest_start == time(9, 0)
        assert retrieved.latest_end == time(16, 0)
        assert retrieved.max_credits == 20


def test_preferences_require_a_student_record(session_factory):
    from datetime import time
    from app.core.errors import NotFoundError
    from app.domain.models import Preferences

    with session_factory() as session:
        account = _account(session, "svc.pref.nostudent@sdu.edu.kz")
        service = AccountSettingsService(session)

        prefs = Preferences(
            earliest_start=time(8, 0),
            latest_end=None,
            preferred_free_days=(),
            preferred_instructors=(),
            max_credits=None,
        )

        with pytest.raises(NotFoundError):
            service.save_preferences(account, prefs)
