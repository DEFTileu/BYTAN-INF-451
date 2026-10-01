"""StudentResolver — the one "which student?" rule behind profile, eligibility and recommendations.

Unit tests with stand-in repositories, so each asserts one thing: which source answered, and
whether the database was consulted at all.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.core.errors import DataUnavailableError, NotFoundError
from app.domain.models import Student
from app.services.students import StudentResolver

STORED = Student(id="student-0123456789abcdef", program="Physics", year=4, credit_limit=21)


class Recording:
    """A repository that records every handle it is asked for."""

    def __init__(self, stored=None):
        self.asked = []
        self._stored = {s.id: s for s in (stored or [])}

    def get(self, student_id):
        self.asked.append(student_id)
        return self._stored.get(student_id)


def account(student_id=None, auth_method="local"):
    return SimpleNamespace(student_id=student_id, auth_method=auth_method)


def test_no_session_and_no_id_is_the_fixture_default_without_the_database():
    repo = Recording([STORED])

    student = StudentResolver(students=repo).resolve()

    assert student.id == "student-0001"
    assert repo.asked == []


def test_an_explicit_fixture_id_wins_over_the_session():
    repo = Recording([STORED])

    student = StudentResolver(students=repo).resolve(
        student_id="student-0001", account=account(STORED.id)
    )

    assert student.id == "student-0001"
    assert repo.asked == []


def test_the_linked_student_is_read_from_the_database():
    student = StudentResolver(students=Recording([STORED])).resolve(account=account(STORED.id))

    assert student == STORED


def test_an_unlinked_session_is_the_fixture_default():
    repo = Recording([STORED])

    assert StudentResolver(students=repo).resolve(account=account(None)).id == "student-0001"
    assert repo.asked == []


def test_the_owner_may_name_their_own_stored_handle():
    student = StudentResolver(students=Recording([STORED])).resolve(
        student_id=STORED.id, account=account(STORED.id)
    )

    assert student == STORED


@pytest.mark.parametrize(
    "caller", [None, account(None), account("student-ffffffffffffffff")], ids=str
)
def test_a_foreign_handle_is_a_404_and_never_touches_the_database(caller):
    """B2 and S6 together: not the owner, so the stored records are not even consulted — which is
    also what keeps the offline demo (no database) answering a 404 rather than a 500."""

    repo = Recording([STORED])

    with pytest.raises(NotFoundError) as caught:
        StudentResolver(students=repo).resolve(student_id=STORED.id, account=caller)

    assert repo.asked == []
    assert caught.value.message == f"no student {STORED.id} in the fixture dataset"


def test_without_a_repository_the_fixture_paths_still_work():
    """The AI tool registry has no database session; it must still answer from the fixture."""

    resolver = StudentResolver()

    assert resolver.resolve().id == "student-0001"
    with pytest.raises(NotFoundError):
        resolver.resolve(student_id="student-0123456789abcdef")


def test_a_linked_account_without_a_repository_is_data_unavailable_not_the_fixture():
    with pytest.raises(DataUnavailableError):
        StudentResolver().resolve(account=account(STORED.id))


def test_a_dangling_link_is_reported_not_papered_over():
    with pytest.raises(NotFoundError):
        StudentResolver(students=Recording()).resolve(account=account(STORED.id))


def test_an_sdu_account_never_reads_its_stored_student():
    repo = Recording([STORED])

    student = StudentResolver(students=repo).resolve(account=account(STORED.id, "sdu"))

    assert student.id == "student-0001"
    assert repo.asked == []


def test_an_sdu_account_cannot_name_its_own_stored_handle_either():
    repo = Recording([STORED])

    with pytest.raises(NotFoundError):
        StudentResolver(students=repo).resolve(
            student_id=STORED.id, account=account(STORED.id, "sdu")
        )

    assert repo.asked == []
