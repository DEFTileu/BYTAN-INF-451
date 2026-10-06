"""Only SDU accounts may use the read-only live transcript route."""

from tests.accounts import create_account_for_client


def test_live_transcript_requires_a_session(client):
    response = client.get("/api/v1/profile/transcript")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_local_account_keeps_its_existing_transcript_in_profile(client):
    create_account_for_client(client, "local.transcript@sdu.edu.kz", "correct-horse")
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "local.transcript@sdu.edu.kz", "password": "correct-horse"},
        ).status_code
        == 200
    )

    response = client.get("/api/v1/profile/transcript")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "sdu_account_required"
    assert client.get("/api/v1/profile").status_code == 200
