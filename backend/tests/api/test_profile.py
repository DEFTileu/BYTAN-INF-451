"""Profile endpoint: the contract's shape, and what it must never expose."""

from __future__ import annotations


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
