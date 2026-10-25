"""Local login/session (BYTAN-13). Registration is in test_register.py (BYTAN-83).

Login/session:
1. Correct email + password -> authenticated, and the session cookie still works on a
   following request (this is what "kept between page reloads" means server-side).
2. Wrong password -> one generic 401, identical for an unknown email and a wrong password.
"""

from __future__ import annotations

from app.core.config import get_settings
from app.core.session import SESSION_COOKIE_NAME, create_session_token
from tests.accounts import create_account_for_client


def test_login_does_not_reveal_that_a_non_sdu_email_is_impossible(client):
    """A distinct 400 here would tell a caller which addresses the API considers possible."""

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "student@gmail.com", "password": "correct-horse"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


# --- login / session (BYTAN-13) -----------------------------------------------------------


def _register(client, email: str, password: str = "correct-horse"):
    account = create_account_for_client(client, email, password)
    return {"id": account.id, "email": account.email}


def test_login_then_me_uses_the_session_cookie(client):
    """QA scenario 1: account -> login -> the cookie works on a following GET /auth/me.

    This is what "the session survives a page reload" means server-side: a second, independent
    request carrying only the cookie the first request set must still resolve to the account.
    """

    account = _register(client, "login.success@sdu.edu.kz", "correct-horse")

    login_response = client.post(
        "/api/v1/auth/login",
        json={"email": "login.success@sdu.edu.kz", "password": "correct-horse"},
    )
    assert login_response.status_code == 200
    assert login_response.json()["id"] == account["id"]
    assert SESSION_COOKIE_NAME in login_response.cookies

    # A separate request, deliberately not reusing anything from the login response but the
    # cookie jar the TestClient already carries.
    me_response = client.get("/api/v1/auth/me")
    assert me_response.status_code == 200
    assert me_response.json()["id"] == account["id"]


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


def _login(client, email: str) -> str:
    response = client.post("/api/v1/auth/login", json={"email": email, "password": "correct-horse"})
    assert response.status_code == 200
    return response.cookies[SESSION_COOKIE_NAME]


def test_logout_revokes_the_captured_cookie_on_the_server(client):
    email = "logout.replay@sdu.edu.kz"
    _register(client, email)
    captured = _login(client, email)
    assert client.get("/api/v1/auth/me").status_code == 200

    assert client.post("/api/v1/auth/logout").status_code == 204

    replay = client.get("/api/v1/auth/me", cookies={SESSION_COOKIE_NAME: captured})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "not_authenticated"


def test_logout_revokes_only_the_presented_session(client):
    email = "logout.concurrent@sdu.edu.kz"
    _register(client, email)
    first = _login(client, email)
    second = _login(client, email)
    assert first != second

    client.post("/api/v1/auth/logout", cookies={SESSION_COOKIE_NAME: first})

    assert client.get("/api/v1/auth/me", cookies={SESSION_COOKIE_NAME: first}).status_code == 401
    assert client.get("/api/v1/auth/me", cookies={SESSION_COOKIE_NAME: second}).status_code == 200


def test_repeated_logout_with_the_same_cookie_is_safe(client):
    email = "logout.twice@sdu.edu.kz"
    _register(client, email)
    token = _login(client, email)

    for _ in range(2):
        response = client.post("/api/v1/auth/logout", cookies={SESSION_COOKIE_NAME: token})
        assert response.status_code == 204


def test_logout_with_a_garbage_cookie_is_not_an_error(client):
    response = client.post("/api/v1/auth/logout", cookies={SESSION_COOKIE_NAME: "not-a-jwt"})

    assert response.status_code == 204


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
