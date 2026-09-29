"""Profile endpoint: the contract's shape, and what it must never expose."""

from __future__ import annotations

from app.services.account import derive_student_id


def test_profile_returns_the_program_year_and_credit_budget(client):
    body = client.get("/api/v1/profile").json()

    assert body["program"] == "Information Systems"
    assert body["year"] == 3
    assert body["credit_limit"] == 21
    assert isinstance(body["earned_credits"], int)


def test_profile_lists_every_attempted_course_with_its_grade(client):
    body = client.get("/api/v1/profile").json()

    attempts = {item["code"]: item for item in body["completed"]}
    assert attempts["INF151"]["grade"] == "A"
    assert attempts["INF151"]["passed"] is True
    # The fixture's failed attempt is listed, and earns nothing.
    assert attempts["INF271"]["passed"] is False
    assert attempts["INF271"]["earned_credits"] == 0


def test_earned_credits_matches_the_sum_of_the_listed_attempts(client):
    """The client renders this number; it must agree with the rows it is shown next to.

    True for this fixture, which has no course passed twice. That case is deliberately not an
    invariant: the total counts a repeated pass once, while summing the rows would count it twice
    — see ``tests/domain/test_profile.py::test_a_retake_earns_its_credits_once``.
    """

    body = client.get("/api/v1/profile").json()

    assert body["earned_credits"] == sum(item["earned_credits"] for item in body["completed"])


def test_profile_counts_passes_and_failures(client):
    body = client.get("/api/v1/profile").json()

    assert body["passed_count"] + body["failed_count"] == len(body["completed"])
    assert body["failed_count"] == 1


def test_a_course_outside_the_catalog_is_reported_not_hidden(client):
    """Nothing in the committed fixture is off-catalog, so the field must at least be present
    and empty — a client branching on it cannot be left guessing whether it exists."""

    body = client.get("/api/v1/profile").json()

    assert body["unknown_codes"] == []


def test_profile_never_exposes_an_identifier(client):
    """No name, email or student handle: none of them belong on this contract (CLAUDE.md §11)."""

    body = client.get("/api/v1/profile").json()

    assert not {"id", "student_id", "name", "email"} & set(body)


def test_an_unknown_student_returns_the_error_envelope(client):
    response = client.get("/api/v1/profile", params={"student_id": "student-nope"})

    assert response.status_code == 404
    error = response.json()["error"]
    assert error["code"] == "not_found"
    assert "student-nope" in error["message"]


def test_an_explicit_student_id_reads_that_student(client):
    body = client.get("/api/v1/profile", params={"student_id": "student-0001"}).json()

    assert body["program"] == "Information Systems"


# --- which student the profile is about (BYTAN-54) -----------------------------------------
#
# The fixture fallback is documented, not accidental (``app.services.profile``): with no session,
# or with a session whose account has never saved its studies, the profile is the fixture's default
# student. Once the account is linked, it is the stored student — programme, year *and* transcript,
# never a mix of the two.

PASSWORD = "correct-horse"


def _sign_in(client, email: str) -> dict:
    created = client.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD})
    assert created.status_code == 201, created.text
    logged_in = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert logged_in.status_code == 200, logged_in.text
    return logged_in.json()


def test_a_session_without_a_linked_student_still_gets_the_fixture(client):
    _sign_in(client, "profile.unlinked@sdu.edu.kz")

    body = client.get("/api/v1/profile").json()

    assert body["program"] == "Information Systems"
    assert body["year"] == 3
    assert body["completed"], "the fixture demo student has a transcript"


def test_once_linked_the_profile_reads_the_stored_student_not_the_fixture(client):
    _sign_in(client, "profile.linked@sdu.edu.kz")
    saved = client.put("/api/v1/account/studies", json={"program": "Mathematics", "year": 1})
    assert saved.status_code == 200

    body = client.get("/api/v1/profile").json()

    assert body["program"] == "Mathematics"
    assert body["year"] == 1
    # And the transcript comes from the same place the programme did: completed_courses, which no
    # import has filled for this handle. Borrowing the fixture student's grades here would report
    # credits nobody earned.
    assert body["completed"] == []
    assert body["earned_credits"] == 0
    assert body["unknown_codes"] == []
    # Still no identifier on the contract, linked or not.
    assert not {"id", "student_id", "name", "email"} & set(body)


def test_an_explicit_student_id_still_overrides_the_session(client):
    """The fixture escape hatch stays usable while signed in and linked."""

    _sign_in(client, "profile.override@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "Mathematics", "year": 1})

    body = client.get("/api/v1/profile", params={"student_id": "student-0001"}).json()

    assert body["program"] == "Information Systems"


def test_logging_out_returns_the_profile_to_the_fixture(client):
    _sign_in(client, "profile.loggedout@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "Mathematics", "year": 1})
    client.post("/api/v1/auth/logout")

    body = client.get("/api/v1/profile").json()

    assert body["program"] == "Information Systems"


def _linked_handle(client, email: str, program: str, year: int) -> str:
    """Sign in as ``email``, save studies, and return the stored handle that now exists."""

    _sign_in(client, email)
    assert (
        client.put("/api/v1/account/studies", json={"program": program, "year": year}).status_code
        == 200
    )
    return derive_student_id(client.get("/api/v1/auth/me").json()["id"])


def _assert_plain_404(response, handle: str) -> None:
    """Indistinguishable from a handle that exists nowhere — see the unknown-student test."""

    assert response.status_code == 404
    error = response.json()["error"]
    assert error["code"] == "not_found"
    assert error["message"] == f"no student {handle} in the fixture dataset"


def test_an_anonymous_caller_cannot_read_a_stored_student_by_handle(client):
    """B2: a handle is not a credential. Before BYTAN-54 an explicit id reached fixture students
    only; it must not become a way to read a real student's transcript without logging in."""

    handle = _linked_handle(client, "profile.victim.anon@sdu.edu.kz", "Physics", 4)
    client.post("/api/v1/auth/logout")

    _assert_plain_404(client.get("/api/v1/profile", params={"student_id": handle}), handle)


def test_another_account_cannot_read_a_stored_student_by_handle(client):
    handle = _linked_handle(client, "profile.victim.other@sdu.edu.kz", "Physics", 4)
    client.post("/api/v1/auth/logout")

    # A different account — itself linked, so "has a student" is not what grants access.
    _linked_handle(client, "profile.snooper@sdu.edu.kz", "Chemistry", 1)

    _assert_plain_404(client.get("/api/v1/profile", params={"student_id": handle}), handle)


def test_the_owner_can_read_their_own_record_by_handle(client):
    handle = _linked_handle(client, "profile.owner.byhandle@sdu.edu.kz", "Physics", 4)

    body = client.get("/api/v1/profile", params={"student_id": handle}).json()

    assert body["program"] == "Physics"
    assert body["year"] == 4
