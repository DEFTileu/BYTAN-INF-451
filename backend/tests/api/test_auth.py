"""Auth endpoints: BYTAN-12 (registration) and BYTAN-13 (login/session) QA scenarios.

Registration:
1. Unused @sdu.edu.kz email + valid password -> account created in our database, 201.
2. Email already registered -> the API says so, and no second account is created.
3. Not an @sdu.edu.kz address -> refused before anything is stored (app.core.email).

Login/session:
1. Correct email + password -> authenticated, and the session cookie still works on a
   following request (this is what "kept between page reloads" means server-side).
2. Wrong password -> one generic 401, identical for an unknown email and a wrong password.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.session import SESSION_COOKIE_NAME, create_session_token
from app.models.account import AccountModel


def test_register_creates_an_account(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "new.student@sdu.edu.kz", "password": "correct-horse"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "new.student@sdu.edu.kz"
    assert body.get("id")
    assert "created_at" in body
    # Never the password, never the hash.
    assert "password" not in body
    assert "password_hash" not in body


def test_register_normalizes_email_case(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "Mixed.Case@sdu.edu.kz", "password": "correct-horse"},
    )

    assert response.status_code == 201
    assert response.json()["email"] == "mixed.case@sdu.edu.kz"


def test_register_rejects_a_duplicate_email(client, test_db_engine):
    payload = {"email": "duplicate@sdu.edu.kz", "password": "correct-horse"}

    first = client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201

    second = client.post("/api/v1/auth/register", json=payload)
    assert second.status_code == 409
    error = second.json()["error"]
    assert error["code"] == "email_already_registered"

    session_factory = sessionmaker(bind=test_db_engine, future=True)
    with session_factory() as session:
        rows = (
            session.execute(
                select(AccountModel).where(AccountModel.email == "duplicate@sdu.edu.kz")
            )
            .scalars()
            .all()
        )
        assert len(rows) == 1, "a second account must never be created for the same email"


def test_register_rejects_a_duplicate_email_regardless_of_case(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "case-dup@sdu.edu.kz", "password": "correct-horse"},
    )
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "Case-Dup@sdu.edu.kz", "password": "another-password"},
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "email_already_registered"


def test_register_rejects_a_short_password(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "short-password@sdu.edu.kz", "password": "short"},
    )

    assert response.status_code == 422


def test_register_rejects_an_invalid_email(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "password": "correct-horse"},
    )

    assert response.status_code == 422


def test_register_refuses_a_non_sdu_email(client):
    """BYTAN accounts belong to SDU students, and the form check is not the rule — app.core.email
    is, and it is the same function an email change goes through."""

    response = client.post(
        "/api/v1/auth/register",
        json={"email": "student@gmail.com", "password": "correct-horse"},
    )

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert "sdu.edu.kz" in error["message"]


def test_login_does_not_reveal_that_a_non_sdu_email_is_impossible(client):
    """A distinct 400 here would tell a caller which addresses the API considers possible."""

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "student@gmail.com", "password": "correct-horse"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_register_endpoint_declares_the_409_response(client):
    schema = client.get("/openapi.json").json()

    operation = schema["paths"]["/api/v1/auth/register"]["post"]
    assert "409" in operation["responses"]
    assert "400" in operation["responses"]


# --- login / session (BYTAN-13) -----------------------------------------------------------


def _register(client, email: str, password: str = "correct-horse"):
    response = client.post("/api/v1/auth/register", json={"email": email, "password": password})
    assert response.status_code == 201
    return response.json()


def test_login_then_me_uses_the_session_cookie(client):
    """QA scenario 1: register -> login -> the cookie works on a following GET /auth/me.

    This is what "the session survives a page reload" means server-side: a second, independent
    request carrying only the cookie the first request set must still resolve to the account.
    """

    account = _register(client, "login.success@sdu.edu.kz", "correct-horse")

    login_response = client.post(
        "/api/v1/auth/login",
        json={"email": "login.success@sdu.edu.kz", "password": "correct-horse"},
    )
    assert login_response.status_code == 200
    assert login_response.json() == account
    assert SESSION_COOKIE_NAME in login_response.cookies

    # A separate request, deliberately not reusing anything from the login response but the
    # cookie jar the TestClient already carries.
    me_response = client.get("/api/v1/auth/me")
    assert me_response.status_code == 200
    assert me_response.json() == account


def test_login_rejects_a_wrong_password(client):
    _register(client, "wrong.password@sdu.edu.kz", "correct-horse")

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "wrong.password@sdu.edu.kz", "password": "not-the-password"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_login_unknown_email_and_wrong_password_are_identical(client):
    _register(client, "known.account@sdu.edu.kz", "correct-horse")

    unknown_email_response = client.post(
        "/api/v1/auth/login",
        json={"email": "never.registered@sdu.edu.kz", "password": "whatever-password"},
    )
    wrong_password_response = client.post(
        "/api/v1/auth/login",
        json={"email": "known.account@sdu.edu.kz", "password": "not-the-password"},
    )

    assert unknown_email_response.status_code == wrong_password_response.status_code == 401
    # Byte-for-byte identical bodies: nothing may reveal which field was wrong.
    assert unknown_email_response.content == wrong_password_response.content
    assert unknown_email_response.json() == wrong_password_response.json()


def test_me_without_a_cookie_is_not_authenticated(client):
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_me_with_a_garbage_cookie_is_not_authenticated(client):
    response = client.get("/api/v1/auth/me", cookies={SESSION_COOKIE_NAME: "not-a-real-token"})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_me_with_an_expired_token_is_not_authenticated(client):
    account = _register(client, "expired.session@sdu.edu.kz", "correct-horse")

    expired_settings = get_settings().model_copy(update={"session_token_expire_minutes": -1})
    expired_token = create_session_token(account["id"], settings=expired_settings)

    response = client.get("/api/v1/auth/me", cookies={SESSION_COOKIE_NAME: expired_token})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_logout_clears_the_cookie_and_ends_the_session(client):
    _register(client, "logout.flow@sdu.edu.kz", "correct-horse")
    client.post(
        "/api/v1/auth/login",
        json={"email": "logout.flow@sdu.edu.kz", "password": "correct-horse"},
    )
    assert client.get("/api/v1/auth/me").status_code == 200

    logout_response = client.post("/api/v1/auth/logout")
    assert logout_response.status_code == 204

    assert client.get("/api/v1/auth/me").status_code == 401


def test_logout_without_a_session_is_not_an_error(client):
    response = client.post("/api/v1/auth/logout")

    assert response.status_code == 204


def test_login_cookie_is_httponly_and_samesite_lax(client):
    _register(client, "cookie.attrs@sdu.edu.kz", "correct-horse")

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "cookie.attrs@sdu.edu.kz", "password": "correct-horse"},
    )

    set_cookie_header = response.headers.get("set-cookie", "")
    assert SESSION_COOKIE_NAME in set_cookie_header
    assert "HttpOnly" in set_cookie_header
    assert "samesite=lax" in set_cookie_header.lower()


def test_login_and_me_endpoints_declare_the_401_response(client):
    schema = client.get("/openapi.json").json()

    login_operation = schema["paths"]["/api/v1/auth/login"]["post"]
    assert "401" in login_operation["responses"]

    me_operation = schema["paths"]["/api/v1/auth/me"]["get"]
    assert "401" in me_operation["responses"]
