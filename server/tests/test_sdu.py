from dataclasses import replace
from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select

from bytan import config, sdu_platform
from bytan.db import Account, AuthSession, SduOAuthState, SduSession, SessionLocal, now
from bytan.routes import sdu as sdu_route
from bytan.sdu_crypto import SessionCipher, SduSessionKeyMissingError
from bytan.security import decode_access_token
from tests.sdu_fake import SDU_EMAIL, TOKEN, TOKEN_EXP, callback, sdu, sign_in, start, _fresh_cache  # noqa: F401

FAILED = "/login"


@pytest.fixture
def sdu_off(monkeypatch):
    from dataclasses import replace
    monkeypatch.setattr(sdu_route, "settings", lambda: replace(config.settings(), sdu_client_id=""))


def test_start_is_404_when_not_configured(client, sdu_off):
    response = client.get("/api/auth/sdu/start", follow_redirects=False)
    assert response.status_code == 404
    assert response.json()["error"] == "not_configured"


def test_start_redirects_to_sdu_with_pkce_and_stores_the_verifier_encrypted(client, sdu):
    response, state = start(client, sdu)
    location = urlparse(response.headers["location"])
    query = parse_qs(location.query)
    assert location.path == "/oauth/authorize"
    assert (query["client_id"], query["scope"], query["response_type"]) == (["bytan-client"], ["data:read"], ["code"])
    assert query["code_challenge_method"] == ["S256"] and "=" not in query["code_challenge"][0]
    assert len(state) >= 32

    nonce = client.cookies.get("bytan_sdu_nonce")
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "path=/api;" in cookie and "max-age=600" in cookie

    with SessionLocal() as db:
        row = db.get(SduOAuthState, state)
        verifier = SessionCipher.from_settings().decrypt(row.encrypted_verifier)
        assert verifier and row.encrypted_verifier != verifier
        assert sdu_platform.challenge_for(verifier) == query["code_challenge"][0]
        assert nonce and nonce not in (row.nonce_hash, row.encrypted_verifier) and row.nonce_hash != nonce
        assert 590 < (row.expires_at - now()).total_seconds() <= 600


def test_start_deletes_expired_states(client, sdu):
    with SessionLocal() as db:
        db.add(SduOAuthState(state="old", encrypted_verifier="x", nonce_hash="y", expires_at=now() - timedelta(minutes=1)))
        db.commit()
    start(client, sdu)
    with SessionLocal() as db:
        assert db.get(SduOAuthState, "old") is None


def test_missing_session_key_is_a_clear_error():
    with pytest.raises(SduSessionKeyMissingError, match="BYTAN_SDU_SESSION_KEY"):
        SessionCipher("")


def test_callback_rejects_a_missing_nonce(client, sdu):
    _, state = start(client, sdu)
    client.cookies.clear()
    response = callback(client, state)
    assert response.headers["location"] == FAILED
    assert response.cookies.get("bytan_notice") == "sdu"


def test_callback_rejects_a_wrong_nonce_and_keeps_the_state_for_its_owner(client, sdu):
    _, state = start(client, sdu)
    nonce = client.cookies.get("bytan_sdu_nonce")
    client.cookies.clear()
    stolen = callback(client, state, headers={"cookie": "bytan_sdu_nonce=not-the-nonce"})
    assert stolen.headers["location"] == FAILED
    owner = callback(client, state, headers={"cookie": f"bytan_sdu_nonce={nonce}"})
    assert owner.headers["location"] == "/"


def test_callback_rejects_an_unknown_state(client, sdu):
    start(client, sdu)
    assert callback(client, "not-the-state").headers["location"] == FAILED


def test_expired_state_is_refused(client, sdu):
    _, state = start(client, sdu)
    with SessionLocal() as db:
        db.get(SduOAuthState, state).expires_at = now() - timedelta(seconds=1)
        db.commit()
    assert callback(client, state).headers["location"] == FAILED
    assert client.get("/api/auth/me").status_code == 401


def test_pkce_mismatch_is_refused(client, sdu):
    _, state = start(client, sdu)
    with SessionLocal() as db:
        db.get(SduOAuthState, state).encrypted_verifier = SessionCipher.from_settings().encrypt("another-verifier")
        db.commit()
    assert callback(client, state).headers["location"] == FAILED
    assert client.get("/api/auth/me").status_code == 401
    with SessionLocal() as db:
        assert db.scalar(select(SduSession.id)) is None


def test_callback_after_access_denied_goes_back_to_login(client, sdu):
    _, state = start(client, sdu)
    assert callback(client, state, params={"error": "access_denied", "code": ""}).headers["location"] == FAILED


def test_callback_imports_the_account_and_stores_an_encrypted_token_bound_to_the_new_session(client, sdu):
    sign_in(client, sdu)

    body = client.get("/api/auth/me").json()
    assert (body["email"], body["source"], body["program"]) == (SDU_EMAIL, "sdu", "Information Systems")
    assert (body["first_name"], body["last_name"]) == ("Aigerim", "Test Student")

    with SessionLocal() as db:
        account = db.scalar(select(Account).where(Account.email == SDU_EMAIL))
        assert [r["code"] for r in account.transcript] == ["MAT161", "INF271"]
        sid = decode_access_token(client.cookies.get("bytan_access"))["sid"]
        row = db.scalar(select(SduSession))
        assert row.auth_session_id == sid == db.scalar(select(AuthSession.id).where(AuthSession.account_id == account.id))
        assert row.encrypted_token != TOKEN and TOKEN not in row.encrypted_token
        assert SessionCipher.from_settings().decrypt(row.encrypted_token) == TOKEN
        assert abs(row.expires_at.timestamp() - TOKEN_EXP) < 1  # the token's own exp
        assert db.scalar(select(SduOAuthState.expires_at)) <= now() + sdu_route.REUSE_WINDOW  # kept only for a repeat redirect


def test_callback_refuses_a_password_account_on_the_same_address(client, sdu):
    with SessionLocal() as db:
        db.add(Account(email=SDU_EMAIL, source="email"))
        db.commit()
    _, state = start(client, sdu)
    assert callback(client, state).headers["location"] == FAILED
    assert client.get("/api/auth/me").status_code == 401


def test_same_student_number_signs_into_the_same_account_after_an_email_change(client, sdu):
    for _ in range(2):
        sign_in(client, sdu)
        sdu.email = "new.address@stu.sdu.edu.kz"
    with SessionLocal() as db:
        accounts = db.scalars(select(Account).where(Account.sdu_id == "210101001")).all()
        assert len(accounts) == 1 and accounts[0].email == SDU_EMAIL
        assert len(db.scalars(select(SduSession)).all()) == 2  # one per signed-in device


def test_second_sign_in_refreshes_the_transcript_and_keeps_the_study_plan(client, sdu):
    sign_in(client, sdu)
    with SessionLocal() as db:
        account = db.scalar(select(Account).where(Account.sdu_id == "210101001"))
        account.transcript, account.study_plan = [], ["MY-PLAN"]
        db.commit()
    sign_in(client, sdu)
    with SessionLocal() as db:
        account = db.scalar(select(Account).where(Account.sdu_id == "210101001"))
        assert len(account.transcript) == 2 and account.study_plan == ["MY-PLAN"]


def test_logout_removes_the_stored_sdu_token(client, sdu):
    sign_in(client, sdu)
    assert client.post("/api/auth/logout").status_code == 204
    with SessionLocal() as db:
        assert db.scalar(select(SduSession.id)) is None


def test_public_client_sends_no_client_secret(client, sdu, monkeypatch):
    # Production reuses the old backend's public PKCE client, which has no secret.
    cfg = replace(sdu_platform.settings(), sdu_client_secret="")
    monkeypatch.setattr(sdu_platform, "settings", lambda: cfg)
    sign_in(client, sdu)
    assert "client_secret" not in sdu.token_forms[-1]


def test_old_callback_path_signs_in_too(client, sdu):
    # SDU Platform still has the old backend's redirect URI registered.
    _, state = start(client, sdu)
    response = client.get("/api/v1/auth/sdu-platform/callback", params={"code": "sdu-code", "state": state},
                          follow_redirects=False)
    assert response.headers["location"] == "/"


def test_sign_in_works_while_the_transcript_endpoint_is_down(client, sdu):
    sdu.transcript_down = True
    sign_in(client, sdu)
    assert client.get("/api/auth/me").status_code == 200


def test_a_repeated_callback_signs_in_too(client, sdu):
    # SDU Platform may redirect twice with the same state; the browser keeps the second response.
    _, state = start(client, sdu)
    nonce = client.cookies.get("bytan_sdu_nonce")
    first = callback(client, state)
    assert first.headers["location"] == "/"
    client.cookies.clear()
    client.cookies.set("bytan_sdu_nonce", nonce, path="/api")
    second = callback(client, state)
    assert second.headers["location"] == "/"
    assert client.get("/api/auth/me").status_code == 200


def test_a_state_is_not_reusable_after_the_window(client, sdu):
    from bytan.db import SessionLocal, SduOAuthState, now
    _, state = start(client, sdu)
    callback(client, state)
    with SessionLocal() as db:
        db.get(SduOAuthState, state).expires_at = now() - timedelta(seconds=1)
        db.commit()
    client.cookies.delete("bytan_access")
    client.cookies.delete("bytan_refresh")
    assert callback(client, state).headers["location"] == FAILED


def test_a_racing_callback_signs_in_to_the_account_the_other_one_created(client, sdu, monkeypatch):
    # Two redirects for a new student arrive together: the other request commits the account first.
    real = sdu_platform.fetch_profile

    async def profile_then_race(token):
        profile = await real(token)
        with SessionLocal() as db:
            db.add(Account(email=profile["email"], source="sdu", sdu_id=profile["sdu_id"]))
            db.commit()
        return profile

    monkeypatch.setattr(sdu_platform, "fetch_profile", profile_then_race)
    _, state = start(client, sdu)
    assert callback(client, state).headers["location"] == "/"
    assert client.get("/api/auth/me").status_code == 200
    with SessionLocal() as db:
        assert len(db.scalars(select(Account)).all()) == 1
