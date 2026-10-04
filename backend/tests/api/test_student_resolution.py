"""One student per session, on every endpoint that reads one (BYTAN-54 review, BUG 1 and BUG 2).

Before this, ``/profile`` read the session's linked student while eligibility and recommendations
read the fixture's default student — so a student who saved "Mathematics, year 1" saw an empty
transcript on their profile and verdicts computed from the fixture's Information Systems transcript.
Every endpoint now goes through ``app.services.students.StudentResolver``.

Reference answers from the committed fixture (``student-0001``): it has passed INF151, INF161,
INF251, INF264 and MAT161. A freshly linked student has passed nothing. So:

* INF251 — the fixture student already passed it; the linked student is missing INF151.
* "what does INF151 unlock?" — nothing new for the fixture student; INF251 and INF264 for the
  linked student.
* recommendations — INF271/INF351/… for the fixture student; INF151/MAT161/INF161 for the linked.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.catalog import CourseModel
from app.scripts.import_transcript import import_transcript_for_account
from app.services.account import derive_student_id
from tests.accounts import create_account_for_client

PASSWORD = "correct-horse"


def _sign_in(client, email: str) -> dict:
    create_account_for_client(client, email, PASSWORD)
    logged_in = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert logged_in.status_code == 200
    return logged_in.json()


def _linked(client, email: str, program: str = "Mathematics", year: int = 1) -> str:
    """Sign in, save studies, return the stored handle now linked to the session."""

    account = _sign_in(client, email)
    assert (
        client.put("/api/v1/account/studies", json={"program": program, "year": year}).status_code
        == 200
    )
    return derive_student_id(account["id"])


def _recommended(client, **params) -> list:
    response = client.get("/api/v1/recommendations", params={"limit": 50, **params})
    assert response.status_code == 200
    return [item["course_code"] for item in response.json()["items"]]


# --- with a linked student, every verdict is about that student ---------------------------


def test_eligibility_answers_from_the_linked_student(client):
    _linked(client, "resolve.elig@sdu.edu.kz")

    body = client.get("/api/v1/eligibility/INF251").json()

    assert body["eligible"] is False
    assert body["missing_prerequisites"] == ["INF151"]


def test_the_selection_check_answers_from_the_linked_student(client):
    _linked(client, "resolve.selection@sdu.edu.kz")

    results = client.post("/api/v1/eligibility/check", json={"course_codes": ["INF251"]}).json()[
        "results"
    ]

    assert results[0]["missing_prerequisites"] == ["INF151"]


def test_unlocks_answers_from_the_linked_student(client):
    _linked(client, "resolve.unlocks@sdu.edu.kz")

    assert client.get("/api/v1/eligibility/INF151/unlocks").json() == ["INF251", "INF264"]


def test_recommendations_answer_from_the_linked_student(client):
    _linked(client, "resolve.recs@sdu.edu.kz")

    assert _recommended(client) == []
    assert _recommended(client, candidates=["INF151", "MAT161", "INF161"]) == [
        "INF151",
        "MAT161",
        "INF161",
    ]


def test_profile_and_eligibility_agree_about_the_student(client):
    """The review's scenario: the profile and the verdicts next to it describe one student."""

    _linked(client, "resolve.agree@sdu.edu.kz")

    profile = client.get("/api/v1/profile").json()
    verdict = client.get("/api/v1/eligibility/INF251").json()

    assert profile["program"] == "Mathematics"
    assert "INF151" not in {c["code"] for c in profile["completed"] if c["passed"]}
    assert verdict["missing_prerequisites"] == ["INF151"]


# --- without a session, or unlinked, the fixture behaviour is unchanged -------------------


def test_without_a_session_every_endpoint_keeps_the_fixture_student(client):
    assert client.get("/api/v1/eligibility/INF251").json()["missing_prerequisites"] == []
    assert client.get("/api/v1/eligibility/INF151/unlocks").json() == []
    assert _recommended(client) == ["INF271", "INF351", "INF372", "MAT271", "INF361"]
    assert client.get("/api/v1/profile").json()["program"] == "Information Systems"


def test_an_unlinked_session_keeps_the_fixture_student(client):
    _sign_in(client, "resolve.unlinked@sdu.edu.kz")

    assert client.get("/api/v1/eligibility/INF151/unlocks").json() == []
    assert _recommended(client) == ["INF271", "INF351", "INF372", "MAT271", "INF361"]


# --- another account's handle is a 404 on every endpoint that accepts student_id ----------


def _requests_for(handle: str):
    return {
        "profile": ("GET", "/api/v1/profile", {"params": {"student_id": handle}}),
        "eligibility": ("GET", "/api/v1/eligibility/INF251", {"params": {"student_id": handle}}),
        "selection": (
            "POST",
            "/api/v1/eligibility/check",
            {"json": {"course_codes": ["INF251"], "student_id": handle}},
        ),
        "unlocks": (
            "GET",
            "/api/v1/eligibility/INF151/unlocks",
            {"params": {"student_id": handle}},
        ),
        "recommendations": ("GET", "/api/v1/recommendations", {"params": {"student_id": handle}}),
    }


ENDPOINTS = ["profile", "eligibility", "selection", "unlocks", "recommendations"]


def _assert_plain_404(response, handle: str) -> None:
    assert response.status_code == 404, response.text
    error = response.json()["error"]
    assert error["code"] == "not_found"
    assert error["message"] == f"no student {handle} in the fixture dataset"


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_an_anonymous_caller_gets_a_404_for_a_stored_handle(client, endpoint):
    handle = _linked(client, f"resolve.victim.anon.{endpoint}@sdu.edu.kz")
    client.post("/api/v1/auth/logout")

    method, path, kwargs = _requests_for(handle)[endpoint]
    _assert_plain_404(client.request(method, path, **kwargs), handle)


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_another_account_gets_a_404_for_a_stored_handle(client, endpoint):
    handle = _linked(client, f"resolve.victim.other.{endpoint}@sdu.edu.kz")
    client.post("/api/v1/auth/logout")
    _linked(client, f"resolve.snooper.{endpoint}@sdu.edu.kz", program="Chemistry")

    method, path, kwargs = _requests_for(handle)[endpoint]
    _assert_plain_404(client.request(method, path, **kwargs), handle)


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_the_owner_may_name_their_own_handle(client, endpoint):
    handle = _linked(client, f"resolve.owner.{endpoint}@sdu.edu.kz")

    method, path, kwargs = _requests_for(handle)[endpoint]
    assert client.request(method, path, **kwargs).status_code == 200


# --- BUG 2: a linked student can be given a transcript -------------------------------------


def test_an_account_import_reaches_the_profile_and_the_verdicts(client, test_db_engine, tmp_path):
    """Save studies -> import the SDU export for that account -> the session sees the credits."""

    session_factory = sessionmaker(
        bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True
    )
    with session_factory() as session:
        for code, title, credits in (("INF151", "Programming I", 6), ("INF161", "Discrete", 5)):
            if session.get(CourseModel, code) is None:
                session.add(CourseModel(code=code, title=title, credits=credits, kind="mandatory"))
        session.commit()

    email = "resolve.imported@sdu.edu.kz"
    _linked(client, email)
    assert client.get("/api/v1/profile").json()["earned_credits"] == 0

    Path(tmp_path, "students.json").write_text(
        json.dumps(
            [
                {
                    "id": "student-from-the-sdu-export",
                    "program": "Information Systems",
                    "year": 3,
                    "credit_limit": 21,
                    "completed": [
                        {"code": "INF151", "grade": "A", "passed": True},
                        {"code": "INF161", "grade": "B+", "passed": True},
                    ],
                }
            ]
        ),
        encoding="utf-8",
    )
    with session_factory() as session:
        import_transcript_for_account(session, tmp_path, email)

    profile = client.get("/api/v1/profile").json()
    assert profile["program"] == "Mathematics"  # the student's own statement is kept
    assert profile["earned_credits"] == 11
    assert {c["code"] for c in profile["completed"]} == {"INF151", "INF161"}
    # And the verdicts moved with it: INF151 is passed now, so INF251 is no longer blocked by it.
    assert client.get("/api/v1/eligibility/INF251").json()["missing_prerequisites"] == []
