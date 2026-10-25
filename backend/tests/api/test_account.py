"""Account settings endpoints (BYTAN-54), through the real app.

QA scenarios, one test each:

1. name — saved, read back on the account, and clearable;
2. email — changed with the current password; rejected generically without it; 409 on a collision;
   400 on a non-SDU address;
3. studies — programme and year saved; the student record is created on the first save and the
   *same* one is reused on the second;
4. every route refuses a request with no session.

``test_db_engine`` is session-scoped and shared, so each test registers its own email.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.models.account import AccountModel
from app.models.student import StudentModel
from tests.accounts import create_account_for_client

PASSWORD = "correct-horse"


@pytest.fixture
def session_factory(test_db_engine):
    return sessionmaker(bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True)


def sign_in(client, email: str, password: str = PASSWORD) -> dict:
    """Create ``email`` and leave the client holding a valid session cookie."""

    create_account_for_client(client, email, password)
    logged_in = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert logged_in.status_code == 200, logged_in.text
    return logged_in.json()


def stored_account(session_factory, email: str) -> AccountModel:
    with session_factory() as session:
        return session.execute(select(AccountModel).where(AccountModel.email == email)).scalar_one()


# --- name ---------------------------------------------------------------------------------


def test_name_is_saved_and_returned_on_the_account(client):
    sign_in(client, "name.save@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/name", json={"first_name": "  Aida ", "last_name": "Sarsenova"}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["first_name"] == "Aida"  # trimmed
    assert body["last_name"] == "Sarsenova"
    # Still never the secret, even on a write response.
    assert "password" not in body
    assert "password_hash" not in body

    # And it survives into the next request's account read.
    assert client.get("/api/v1/auth/me").json()["first_name"] == "Aida"


def test_a_null_name_clears_it(client):
    sign_in(client, "name.clear@sdu.edu.kz")
    client.put("/api/v1/account/name", json={"first_name": "Aida", "last_name": "Sarsenova"})

    response = client.put("/api/v1/account/name", json={"first_name": None, "last_name": None})

    assert response.status_code == 200
    assert response.json()["first_name"] is None
    assert response.json()["last_name"] is None


def test_a_blank_name_is_stored_as_null_not_an_empty_string(client, session_factory):
    """One representation of "no name given", so no reader has to handle two."""

    sign_in(client, "name.blank@sdu.edu.kz")

    response = client.put("/api/v1/account/name", json={"first_name": "   ", "last_name": ""})

    assert response.status_code == 200
    assert response.json()["first_name"] is None
    account = stored_account(session_factory, "name.blank@sdu.edu.kz")
    assert account.first_name is None
    assert account.last_name is None


def test_a_name_longer_than_the_column_is_rejected(client):
    sign_in(client, "name.toolong@sdu.edu.kz")

    response = client.put("/api/v1/account/name", json={"first_name": "a" * 81, "last_name": None})

    assert response.status_code == 422


def test_changing_the_name_needs_no_password(client):
    """The guard is on email and password only — see app.services.account."""

    sign_in(client, "name.nopassword@sdu.edu.kz")

    response = client.put("/api/v1/account/name", json={"first_name": "Aida", "last_name": None})

    assert response.status_code == 200


# --- email --------------------------------------------------------------------------------


def test_email_changes_with_the_current_password(client):
    sign_in(client, "email.before@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/email",
        json={"current_password": PASSWORD, "email": "Email.After@SDU.edu.kz"},
    )

    assert response.status_code == 200
    # Normalized exactly as registration normalizes it.
    assert response.json()["email"] == "email.after@sdu.edu.kz"
    # The new address is what logs in now.
    client.post("/api/v1/auth/logout")
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "email.after@sdu.edu.kz", "password": PASSWORD},
        ).status_code
        == 200
    )


def test_a_wrong_current_password_fails_like_a_failed_login(client):
    """Same status, same code, same message — a settings check must not be distinguishable."""

    sign_in(client, "email.wrongpw@sdu.edu.kz")

    settings_response = client.put(
        "/api/v1/account/email",
        json={"current_password": "not-the-password", "email": "email.wrongpw2@sdu.edu.kz"},
    )
    login_response = client.post(
        "/api/v1/auth/login",
        json={"email": "email.wrongpw@sdu.edu.kz", "password": "not-the-password"},
    )

    assert settings_response.status_code == login_response.status_code == 401
    assert settings_response.json() == login_response.json()
    assert settings_response.json()["error"]["code"] == "invalid_credentials"


def test_a_wrong_password_changes_nothing(client, session_factory):
    sign_in(client, "email.unchanged@sdu.edu.kz")

    client.put(
        "/api/v1/account/email",
        json={"current_password": "not-the-password", "email": "email.hijacked@sdu.edu.kz"},
    )

    assert stored_account(session_factory, "email.unchanged@sdu.edu.kz").email == (
        "email.unchanged@sdu.edu.kz"
    )


def test_a_taken_email_reuses_the_registration_conflict(client):
    sign_in(client, "email.occupier@sdu.edu.kz")
    client.post("/api/v1/auth/logout")
    sign_in(client, "email.mover@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/email",
        json={"current_password": PASSWORD, "email": "email.occupier@sdu.edu.kz"},
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "email_already_registered"


def test_a_non_sdu_email_is_refused(client):
    sign_in(client, "email.nonsdu@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/email",
        json={"current_password": PASSWORD, "email": "student@gmail.com"},
    )

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert "sdu.edu.kz" in error["message"]


def test_setting_the_same_email_again_is_not_a_conflict(client):
    """The student asked for the state the account is already in; that is not a collision."""

    sign_in(client, "email.idempotent@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/email",
        json={"current_password": PASSWORD, "email": "Email.Idempotent@sdu.edu.kz"},
    )

    assert response.status_code == 200
    assert response.json()["email"] == "email.idempotent@sdu.edu.kz"


def test_the_wrong_password_is_checked_before_the_address(client):
    """Otherwise the 400/409 would be a probe for which addresses are taken."""

    sign_in(client, "email.orderofchecks@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/email",
        json={"current_password": "not-the-password", "email": "not-even-sdu@gmail.com"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


# --- studies ------------------------------------------------------------------------------


def test_studies_are_saved_and_a_student_record_is_created(client, session_factory):
    account = sign_in(client, "studies.first@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/studies", json={"program": "  Computer Science ", "year": 2}
    )

    assert response.status_code == 200
    body = response.json()
    assert body == {
        "program": "Computer Science",
        "year": 2,
        "credit_limit": 21,
        "credit_limit_known": True,
        "source": "bytan",
        "editable": True,
    }

    with session_factory() as session:
        stored = session.get(AccountModel, account["id"])
        assert stored.student_id is not None, "this is the story that populates the link"
        # The handle is pseudonymous and derived, never the email.
        assert stored.student_id.startswith("student-")
        assert "studies.first" not in stored.student_id
        student = session.get(StudentModel, stored.student_id)
        assert (student.program, student.year) == ("Computer Science", 2)


def test_a_second_save_reuses_the_same_student_record(client, session_factory):
    account = sign_in(client, "studies.second@sdu.edu.kz")

    client.put("/api/v1/account/studies", json={"program": "Computer Science", "year": 2})
    with session_factory() as session:
        first_handle = session.get(AccountModel, account["id"]).student_id

    response = client.put(
        "/api/v1/account/studies", json={"program": "Information Systems", "year": 3}
    )

    assert response.status_code == 200
    assert response.json() == {
        "program": "Information Systems",
        "year": 3,
        "credit_limit": 21,
        "credit_limit_known": True,
        "source": "bytan",
        "editable": True,
    }
    with session_factory() as session:
        assert session.get(AccountModel, account["id"]).student_id == first_handle
        handles = session.scalars(select(StudentModel.id)).all()
        assert handles.count(first_handle) == 1, "no second student row may be minted"


@pytest.mark.parametrize(
    ("label", "payload"),
    [
        ("year-below-one", {"program": "Computer Science", "year": 0}),
        ("year-above-six", {"program": "Computer Science", "year": 7}),
        ("year-is-a-typo-for-a-date", {"program": "Computer Science", "year": 2026}),
        ("empty-program", {"program": "", "year": 2}),
        ("whitespace-program", {"program": "   ", "year": 2}),
        ("program-longer-than-the-column", {"program": "x" * 121, "year": 2}),
    ],
)
def test_studies_are_bounded_not_free_text(client, label, payload):
    """A year of 2026 or a 200-character programme would reach app.domain as a real standing."""

    sign_in(client, f"studies.bounds.{label}@sdu.edu.kz")

    assert client.put("/api/v1/account/studies", json=payload).status_code == 422


# --- reading the saved studies -------------------------------------------------------------


def test_an_account_with_no_saved_studies_reads_null_not_the_fixture(client):
    """A brand-new student must not see the demo student's programme presented as their own."""

    sign_in(client, "studies.read.unlinked@sdu.edu.kz")

    response = client.get("/api/v1/account/studies")

    assert response.status_code == 200
    assert response.json() is None
    # The profile still serves the fixture for the same session — that fallback is the demo's,
    # and it must not have leaked into this read.
    assert client.get("/api/v1/profile").json()["program"] == "Information Systems"


def test_saved_studies_are_read_back(client):
    sign_in(client, "studies.read.linked@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "Mathematics", "year": 2})

    response = client.get("/api/v1/account/studies")

    assert response.status_code == 200
    assert response.json() == {
        "program": "Mathematics",
        "year": 2,
        "credit_limit": 21,
        "credit_limit_known": True,
        "source": "bytan",
        "editable": True,
    }


def test_another_accounts_studies_are_never_visible(client):
    sign_in(client, "studies.read.owner@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "Physics", "year": 4})
    client.post("/api/v1/auth/logout")

    sign_in(client, "studies.read.stranger@sdu.edu.kz")
    assert client.get("/api/v1/account/studies").json() is None

    client.put("/api/v1/account/studies", json={"program": "Chemistry", "year": 1})
    assert client.get("/api/v1/account/studies").json()["program"] == "Chemistry"

    client.post("/api/v1/auth/logout")
    client.post(
        "/api/v1/auth/login",
        json={"email": "studies.read.owner@sdu.edu.kz", "password": PASSWORD},
    )
    assert client.get("/api/v1/account/studies").json() == {
        "program": "Physics",
        "year": 4,
        "credit_limit": 21,
        "credit_limit_known": True,
        "source": "bytan",
        "editable": True,
    }


def test_reading_studies_without_a_session_is_refused(client):
    response = client.get("/api/v1/account/studies")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


# --- every route needs a session ----------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("/api/v1/account/name", {"first_name": "Aida", "last_name": None}),
        ("/api/v1/account/email", {"current_password": PASSWORD, "email": "x@sdu.edu.kz"}),
        ("/api/v1/account/studies", {"program": "Computer Science", "year": 2}),
    ],
)
def test_no_session_is_refused(client, path, payload):
    response = client.put(path, json=payload)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_the_settings_routes_declare_their_error_responses(client):
    schema = client.get("/openapi.json").json()

    assert "401" in schema["paths"]["/api/v1/account/name"]["put"]["responses"]
    email = schema["paths"]["/api/v1/account/email"]["put"]["responses"]
    assert {"400", "401", "409"} <= set(email)
    assert "/api/v1/account/password" not in schema["paths"]
    for path in ("name", "studies"):
        assert "409" in schema["paths"][f"/api/v1/account/{path}"]["put"]["responses"]
    assert "401" in schema["paths"]["/api/v1/account/studies"]["put"]["responses"]
    assert "401" in schema["paths"]["/api/v1/account/studies"]["get"]["responses"]
    assert "401" in schema["paths"]["/api/v1/account/preferences"]["get"]["responses"]
    assert "401" in schema["paths"]["/api/v1/account/preferences"]["put"]["responses"]


# --- preferences -------------------------------------------------------------------


def test_preferences_start_as_null(client):
    """No preferences are set until the student saves them."""
    sign_in(client, "pref.empty@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})

    response = client.get("/api/v1/account/preferences")

    assert response.status_code == 200
    assert response.json() is None


def test_preferences_are_saved_and_returned(client):
    """Preferences can be set and retrieved."""
    sign_in(client, "pref.save@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})

    response = client.put(
        "/api/v1/account/preferences",
        json={
            "earliest_start": "08:00",
            "latest_end": "17:00",
            "preferred_free_days": ["monday", "friday"],
            "preferred_instructors": ["Dr. Smith", "Prof. Jones"],
            "max_credits": 18,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["earliest_start"] == "08:00:00"
    assert body["latest_end"] == "17:00:00"
    assert body["preferred_free_days"] == ["monday", "friday"]
    assert body["preferred_instructors"] == ["Dr. Smith", "Prof. Jones"]
    assert body["max_credits"] == 18


def test_preferences_can_be_partial(client):
    """Some preferences can be omitted."""
    sign_in(client, "pref.partial@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})

    response = client.put(
        "/api/v1/account/preferences",
        json={
            "earliest_start": "09:00",
            "latest_end": None,
            "preferred_free_days": [],
            "preferred_instructors": [],
            "max_credits": None,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["earliest_start"] == "09:00:00"
    assert body["latest_end"] is None
    assert body["preferred_free_days"] == []
    assert body["preferred_instructors"] == []
    assert body["max_credits"] is None


def test_preferences_are_updated_not_duplicated(client, session_factory):
    """Saving preferences twice updates the same record, not creates two."""
    sign_in(client, "pref.update@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})

    client.put(
        "/api/v1/account/preferences",
        json={
            "earliest_start": "08:00",
            "latest_end": None,
            "preferred_free_days": [],
            "preferred_instructors": [],
            "max_credits": None,
        },
    )

    response = client.put(
        "/api/v1/account/preferences",
        json={
            "earliest_start": "09:00",
            "latest_end": "16:00",
            "preferred_free_days": ["wednesday"],
            "preferred_instructors": [],
            "max_credits": 20,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["earliest_start"] == "09:00:00"
    assert body["latest_end"] == "16:00:00"

    with session_factory() as session:
        from app.models.account import AccountPreferenceModel

        count = (
            session.query(AccountPreferenceModel)
            .join(AccountModel, AccountModel.id == AccountPreferenceModel.account_id)
            .filter(AccountModel.email == "pref.update@sdu.edu.kz")
            .count()
        )
        assert count == 1


def test_preferences_are_retrieved_correctly(client):
    """Preferences saved are retrieved unchanged."""
    sign_in(client, "pref.retrieve@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})

    client.put(
        "/api/v1/account/preferences",
        json={
            "earliest_start": "08:00",
            "latest_end": "17:00",
            "preferred_free_days": ["monday", "friday"],
            "preferred_instructors": ["Dr. Smith"],
            "max_credits": 18,
        },
    )

    response = client.get("/api/v1/account/preferences")

    assert response.status_code == 200
    body = response.json()
    assert body["earliest_start"] == "08:00:00"
    assert body["latest_end"] == "17:00:00"
    assert body["preferred_free_days"] == ["monday", "friday"]
    assert body["preferred_instructors"] == ["Dr. Smith"]
    assert body["max_credits"] == 18


def test_preferences_validation_rejects_invalid_earliest_start(client):
    """Validation: earliest_start must be before latest_end if both set."""
    sign_in(client, "pref.validate1@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})

    response = client.put(
        "/api/v1/account/preferences",
        json={
            "earliest_start": "17:00",
            "latest_end": "08:00",
            "preferred_free_days": [],
            "preferred_instructors": [],
            "max_credits": None,
        },
    )

    assert response.status_code == 422


def test_preferences_save_without_a_student_record(client, session_factory):
    """Preferences belong to the account; no local studies are needed to save them."""
    sign_in(client, "pref.nostudent@sdu.edu.kz")
    body = {
        "earliest_start": "08:00",
        "latest_end": None,
        "preferred_free_days": ["friday"],
        "preferred_instructors": [],
        "max_credits": None,
    }

    response = client.put("/api/v1/account/preferences", json=body)

    assert response.status_code == 200
    assert client.get("/api/v1/account/preferences").json()["preferred_free_days"] == ["friday"]
    assert stored_account(session_factory, "pref.nostudent@sdu.edu.kz").student_id is None


def test_preferences_are_isolated_between_accounts(client):
    sign_in(client, "pref.iso.a@sdu.edu.kz")
    client.put("/api/v1/account/preferences", json={"max_credits": 15})
    client.post("/api/v1/auth/logout")
    sign_in(client, "pref.iso.b@sdu.edu.kz")

    assert client.get("/api/v1/account/preferences").json() is None


def test_an_sdu_account_without_a_student_saves_and_reloads_preferences(client, session_factory):
    from app.core.session import SESSION_COOKIE_NAME, create_session_token
    from app.models.account import AuthMethod, new_account_id

    account_id = new_account_id()
    with session_factory() as session:
        session.add(
            AccountModel(
                id=account_id,
                email=f"{account_id}@stu.sdu.edu.kz",
                password_hash=None,
                auth_method=AuthMethod.SDU.value,
            )
        )
        session.commit()
    client.cookies.set(SESSION_COOKIE_NAME, create_session_token(account_id))
    assert client.get("/api/v1/account/preferences").json() is None

    saved = client.put(
        "/api/v1/account/preferences",
        json={"latest_end": "17:00", "preferred_free_days": ["monday"], "max_credits": 18},
    )

    assert saved.status_code == 200
    reloaded = client.get("/api/v1/account/preferences").json()
    assert reloaded["latest_end"] == "17:00:00"
    assert reloaded["preferred_free_days"] == ["monday"]
    assert reloaded["max_credits"] == 18
    with session_factory() as session:
        assert session.get(AccountModel, account_id).student_id is None


def test_instructor_names_containing_commas_round_trip(client):
    sign_in(client, "pref.comma@sdu.edu.kz")
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})
    names = ["Surname Name, Doctor of Science", "Other Person"]

    put = client.put(
        "/api/v1/account/preferences",
        json={"preferred_instructors": names, "preferred_free_days": ["friday"]},
    )
    got = client.get("/api/v1/account/preferences")

    assert put.status_code == 200
    assert got.json()["preferred_instructors"] == names
    assert got.json()["preferred_free_days"] == ["friday"]


def _saved_profile_client(client, email: str) -> None:
    sign_in(client, email)
    client.put("/api/v1/account/studies", json={"program": "CS", "year": 2})


BUILD = {"course_codes": ["INF271", "INF351", "MAT271", "INF372"], "limit": 1}


def _signals(response) -> set:
    return {s["signal"] for s in response.json()["timetables"][0]["scores"]}


def test_build_uses_the_saved_profile_when_the_body_has_none(client):
    _saved_profile_client(client, "pref.build1@sdu.edu.kz")
    client.put("/api/v1/account/preferences", json={"preferred_free_days": ["monday"]})

    response = client.post("/api/v1/timetable/build", json=BUILD)

    assert response.status_code == 200
    assert "free_monday" in _signals(response)
    assert response.json()["timetables"][0]["score"] == 4.0


def test_build_body_preferences_override_the_saved_profile(client):
    _saved_profile_client(client, "pref.build2@sdu.edu.kz")
    client.put("/api/v1/account/preferences", json={"preferred_free_days": ["monday"]})

    response = client.post(
        "/api/v1/timetable/build",
        json={**BUILD, "preferences": {"preferred_free_days": ["friday"]}},
    )

    signals = _signals(response)
    assert "free_friday" in signals
    assert "free_monday" not in signals


def test_anonymous_build_is_unchanged(client):
    response = client.post("/api/v1/timetable/build", json=BUILD)

    assert response.status_code == 200
    assert _signals(response) == {"compactness"}


def test_equal_start_and_end_times_are_rejected(client):
    _saved_profile_client(client, "pref.equal@sdu.edu.kz")

    response = client.put(
        "/api/v1/account/preferences", json={"earliest_start": "09:00", "latest_end": "09:00"}
    )

    assert response.status_code == 422


def test_times_with_a_utc_offset_are_rejected(client):
    _saved_profile_client(client, "pref.offset@sdu.edu.kz")

    response = client.put("/api/v1/account/preferences", json={"earliest_start": "08:00+05:00"})

    assert response.status_code == 422


@pytest.mark.parametrize("credits", [0, -3, 31])
def test_max_credits_out_of_range_is_rejected(client, credits):
    _saved_profile_client(client, f"pref.credits{credits}@sdu.edu.kz")

    response = client.put("/api/v1/account/preferences", json={"max_credits": credits})

    assert response.status_code == 422


def test_unknown_weekday_is_rejected(client):
    _saved_profile_client(client, "pref.funday@sdu.edu.kz")

    response = client.put("/api/v1/account/preferences", json={"preferred_free_days": ["funday"]})

    assert response.status_code == 422


def test_preferences_require_a_session(client):
    assert client.get("/api/v1/account/preferences").status_code == 401
    assert client.put("/api/v1/account/preferences", json={}).status_code == 401


def test_one_account_cannot_read_or_change_anothers_preferences(client, test_db_engine):
    from fastapi.testclient import TestClient

    from app.main import app

    _saved_profile_client(client, "pref.owner@sdu.edu.kz")
    client.put("/api/v1/account/preferences", json={"max_credits": 18})

    with TestClient(app) as other:
        _saved_profile_client(other, "pref.other@sdu.edu.kz")
        assert other.get("/api/v1/account/preferences").json() is None
        other.put("/api/v1/account/preferences", json={"max_credits": 6})

    assert client.get("/api/v1/account/preferences").json()["max_credits"] == 18
