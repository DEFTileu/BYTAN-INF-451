"""Registration endpoint: BYTAN-12 QA scenarios.

1. Unused email + valid password -> account created in our database, 201.
2. Email already registered -> the API says so, and no second account is created.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.models.account import AccountModel


def test_register_creates_an_account(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "new.student@example.com", "password": "correct-horse"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "new.student@example.com"
    assert body.get("id")
    assert "created_at" in body
    # Never the password, never the hash.
    assert "password" not in body
    assert "password_hash" not in body


def test_register_normalizes_email_case(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "Mixed.Case@Example.COM", "password": "correct-horse"},
    )

    assert response.status_code == 201
    assert response.json()["email"] == "mixed.case@example.com"


def test_register_rejects_a_duplicate_email(client, test_db_engine):
    payload = {"email": "duplicate@example.com", "password": "correct-horse"}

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
                select(AccountModel).where(AccountModel.email == "duplicate@example.com")
            )
            .scalars()
            .all()
        )
        assert len(rows) == 1, "a second account must never be created for the same email"


def test_register_rejects_a_duplicate_email_regardless_of_case(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "case-dup@example.com", "password": "correct-horse"},
    )
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "Case-Dup@Example.com", "password": "another-password"},
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "email_already_registered"


def test_register_rejects_a_short_password(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "short-password@example.com", "password": "short"},
    )

    assert response.status_code == 422


def test_register_rejects_an_invalid_email(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "password": "correct-horse"},
    )

    assert response.status_code == 422


def test_register_endpoint_declares_the_409_response(client):
    schema = client.get("/openapi.json").json()

    operation = schema["paths"]["/api/v1/auth/register"]["post"]
    assert "409" in operation["responses"]
