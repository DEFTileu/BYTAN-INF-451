import hashlib
from datetime import datetime

from sqlalchemy import select, update

from bytan.db import AuthSession, SessionLocal
from bytan.security import hash_password, verify_password
from tests.conftest import EMAIL, PASSWORD


def test_password_hash_round_trip():
    stored = hash_password(PASSWORD)
    assert stored.startswith("scrypt$")
    assert verify_password(PASSWORD, stored)
    assert not verify_password("wrong-password", stored)
    assert not verify_password(PASSWORD, "")


def test_methods_offers_email_and_no_sdu_without_config(client):
    assert client.get("/api/auth/methods").json() == {"email": True, "sdu": False}


def test_register_normalizes_email_seeds_demo_student_and_signs_in(client):
    response = client.post("/api/auth/register", json={"email": "  Student@EXAMPLE.com ", "password": PASSWORD})
    assert response.status_code == 200
    me = response.json()
    assert me["email"] == "student@example.com"
    assert (me["program"], me["year"], me["credit_limit"]) == ("Information Systems", 3, 21)
    assert client.get("/api/auth/me").json()["email"] == "student@example.com"


def test_non_sdu_account_gets_demo_catalog_and_profile(client):
    response = client.post("/api/auth/register", json={"email": "Someone@gmail.com", "password": PASSWORD})
    assert response.status_code == 200
    assert response.json()["email"] == "someone@gmail.com"
    assert response.json()["source"] == "email"
    assert client.get("/api/me/profile").json()["study_plan"]
    assert client.get("/api/courses").json()


def test_sdu_email_cannot_be_claimed_before_or_after_sdu_sign_in_is_enabled(client, monkeypatch):
    from dataclasses import replace
    from bytan.config import settings
    from bytan.routes import auth
    original = settings()
    for client_id in ("", "client"):
        monkeypatch.setattr(auth, "settings", lambda: replace(original, sdu_client_id=client_id))
        for email in ("person@sdu.edu.kz", "person@stu.sdu.edu.kz"):
            assert client.post("/api/auth/register", json={"email": email, "password": PASSWORD}).status_code == 422


def test_register_rejects_duplicate_email_in_any_case(signed_in):
    response = signed_in.post("/api/auth/register", json={"email": EMAIL.upper(), "password": PASSWORD})
    assert response.status_code == 409
    assert response.json()["error"] == "email_taken"


def test_login_with_correct_password_signs_in_again(signed_in):
    assert signed_in.post("/api/auth/logout").status_code == 204
    response = signed_in.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert response.status_code == 200
    assert response.json()["email"] == EMAIL
    assert signed_in.get("/api/auth/me").status_code == 200


def test_login_rejects_wrong_password_and_unknown_email_the_same_way(signed_in):
    wrong = signed_in.post("/api/auth/login", json={"email": EMAIL, "password": "not-the-password"})
    unknown = signed_in.post("/api/auth/login", json={"email": "nobody@sdu.edu.kz", "password": PASSWORD})
    for response in (wrong, unknown):
        assert response.status_code == 401
        assert response.json()["error"] == "bad_credentials"


def test_me_requires_a_session(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 401
    assert response.json() == {"error": "unauthenticated", "message": "Sign in to continue"}


def test_logout_ends_the_session(signed_in):
    assert signed_in.post("/api/auth/logout").status_code == 204
    assert signed_in.get("/api/auth/me").status_code == 401


def test_expired_session_is_rejected(signed_in):
    with SessionLocal() as db:
        db.execute(update(AuthSession).values(expires_at=datetime(2000, 1, 1)))
        db.commit()
    assert signed_in.get("/api/auth/me").status_code == 401


def test_refresh_token_is_stored_only_as_its_hash(signed_in):
    token = signed_in.cookies["bytan_refresh"]
    with SessionLocal() as db:
        rows = db.scalars(select(AuthSession)).all()
    assert [row.refresh_hash for row in rows] == [hashlib.sha256(token.encode()).hexdigest()]


def test_production_has_no_email_accounts(client, monkeypatch):
    from dataclasses import replace
    from bytan.config import settings
    from bytan.routes import auth
    monkeypatch.setattr(auth, "settings", lambda: replace(settings(), email_sign_in=False))
    assert client.get("/api/auth/methods").json()["email"] is False
    body = {"email": "new@sdu.edu.kz", "password": "password123"}
    assert client.post("/api/auth/register", json=body).status_code == 404
    assert client.post("/api/auth/login", json=body).status_code == 404
