from datetime import timedelta

import jwt
from sqlalchemy import select

from bytan.config import settings
from bytan.db import AuthSession, SduSession, SessionLocal, now
from bytan.security import make_access_token
from tests.conftest import EMAIL, PASSWORD


def _session() -> AuthSession:
    with SessionLocal() as db:
        return db.scalars(select(AuthSession)).one()


def _token(session: AuthSession | None = None, **override) -> str:
    """Build an access JWT by hand so a test can control exp/iss/typ without waiting."""
    session = session or _session()
    cfg = settings()
    claims = {"sub": session.account_id, "sid": session.id, "jti": "t", "iat": now(), "exp": now() + timedelta(minutes=5),
              "iss": cfg.jwt_issuer, "typ": "access", **override}
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, override.pop("_secret", cfg.jwt_secret), algorithm="HS256")


def _age_rotation(seconds: int) -> None:
    with SessionLocal() as db:
        db.scalars(select(AuthSession)).one().last_used_at = now() - timedelta(seconds=seconds)
        db.commit()


def _use(client, token: str) -> None:
    client.cookies.delete("bytan_access")
    client.cookies.set("bytan_access", token, domain="testserver.local")


def _set_cookie(response, name: str) -> str:
    return next(h for h in response.headers.get_list("set-cookie") if h.startswith(f"{name}="))


def test_register_and_login_set_both_cookies_with_the_right_flags(client):
    for url in ("/api/auth/register", "/api/auth/login"):
        if url.endswith("login"):
            client.post("/api/auth/logout")
        response = client.post(url, json={"email": EMAIL, "password": PASSWORD})
        assert response.status_code == 200
        access, refresh = _set_cookie(response, "bytan_access").lower(), _set_cookie(response, "bytan_refresh").lower()
        assert "httponly" in access and "samesite=lax" in access and "path=/;" in access + ";"
        assert f"max-age={settings().refresh_days * 86400}" in access  # outlives the JWT so token_expired can happen
        assert "httponly" in refresh and "samesite=lax" in refresh and "path=/api/auth" in refresh
        assert f"max-age={settings().refresh_days * 86400}" in refresh
        assert "secure" not in access and "secure" not in refresh


def test_access_token_carries_the_documented_claims(signed_in):
    session = _session()
    claims = jwt.decode(signed_in.cookies["bytan_access"], settings().jwt_secret, algorithms=["HS256"],
                        issuer=settings().jwt_issuer)
    assert (claims["sub"], claims["sid"], claims["typ"]) == (session.account_id, session.id, "access")
    assert claims["exp"] - claims["iat"] == settings().access_minutes * 60
    assert {"jti", "iat", "exp", "iss"} <= claims.keys()


def test_expired_access_is_token_expired_then_refresh_restores_access(signed_in):
    _use(signed_in, _token(exp=now() - timedelta(minutes=1)))
    response = signed_in.get("/api/auth/me")
    assert (response.status_code, response.json()["error"]) == (401, "token_expired")
    assert signed_in.post("/api/auth/refresh").status_code == 204
    assert signed_in.get("/api/auth/me").status_code == 200


def test_tampered_wrong_issuer_and_wrong_type_tokens_are_rejected(signed_in):
    good = _token()
    forged = [
        good[:-4] + ("AAAA" if not good.endswith("AAAA") else "BBBB"),
        _token(iss="someone-else"),
        _token(typ="refresh"),
        _token(typ=None),
        jwt.encode({"sub": "x", "sid": "x", "jti": "t", "iat": now(), "exp": now() + timedelta(minutes=5),
                    "iss": settings().jwt_issuer, "typ": "access"}, "another-secret-another-secret-12345",
                   algorithm="HS256"),
    ]
    for token in forged:
        _use(signed_in, token)
        response = signed_in.get("/api/auth/me")
        assert (response.status_code, response.json()["error"]) == (401, "unauthenticated")


def test_unknown_session_id_is_rejected(signed_in):
    _use(signed_in, _token(sid="0" * 32))
    assert signed_in.get("/api/auth/me").json()["error"] == "unauthenticated"


def test_refresh_rotates_the_token_and_remembers_the_previous_hash(signed_in):
    old = signed_in.cookies["bytan_refresh"]
    assert signed_in.post("/api/auth/refresh").status_code == 204
    assert signed_in.cookies["bytan_refresh"] != old
    session = _session()
    import hashlib
    assert session.previous_hash == hashlib.sha256(old.encode()).hexdigest()
    assert session.refresh_hash == hashlib.sha256(signed_in.cookies["bytan_refresh"].encode()).hexdigest()
    assert signed_in.get("/api/auth/me").status_code == 200


def test_reusing_a_rotated_refresh_token_revokes_the_session(signed_in):
    stolen = signed_in.cookies["bytan_refresh"]
    assert signed_in.post("/api/auth/refresh").status_code == 204
    _age_rotation(30 + 1)
    signed_in.cookies.delete("bytan_refresh")
    signed_in.cookies.set("bytan_refresh", stolen, domain="testserver.local", path="/api/auth")
    response = signed_in.post("/api/auth/refresh")
    assert (response.status_code, response.json()["error"]) == (401, "refresh_invalid")
    assert _session().revoked_at is not None
    assert signed_in.get("/api/auth/me").status_code == 401


def test_refresh_without_a_valid_token_is_refresh_invalid_and_clears_cookies(client):
    response = client.post("/api/auth/refresh")
    assert (response.status_code, response.json()["error"]) == (401, "refresh_invalid")
    cleared = response.headers.get_list("set-cookie")
    assert any(h.startswith("bytan_access=") and "Max-Age=0" in h for h in cleared)
    assert any(h.startswith("bytan_refresh=") and "Max-Age=0" in h and "Path=/api/auth" in h for h in cleared)


def test_expired_refresh_session_is_refresh_invalid(signed_in):
    with SessionLocal() as db:
        db.scalars(select(AuthSession)).one().expires_at = now() - timedelta(seconds=1)
        db.commit()
    assert signed_in.post("/api/auth/refresh").json()["error"] == "refresh_invalid"


def test_logout_revokes_immediately_and_old_access_token_stops_working(signed_in):
    old_access = signed_in.cookies["bytan_access"]
    assert signed_in.post("/api/auth/logout").status_code == 204
    assert _session().revoked_at is not None
    fresh = type(signed_in)(signed_in.app)
    assert fresh.get("/api/auth/me", headers={"Authorization": f"Bearer {old_access}"}).status_code == 401
    assert signed_in.post("/api/auth/refresh").json()["error"] == "refresh_invalid"


def test_logout_works_with_an_expired_access_token_and_drops_the_sdu_session(signed_in):
    session = _session()
    with SessionLocal() as db:
        db.add(SduSession(account_id=session.account_id, auth_session_id=session.id, encrypted_token="x",
                          expires_at=now() + timedelta(hours=1)))
        db.commit()
    _use(signed_in, _token(session, exp=now() - timedelta(minutes=1)))
    assert signed_in.post("/api/auth/logout").status_code == 204
    with SessionLocal() as db:
        assert db.scalars(select(SduSession)).all() == []
    assert _session().revoked_at is not None


def test_logout_all_revokes_every_session_of_the_account(signed_in):
    other = type(signed_in)(signed_in.app)
    assert other.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 200
    assert signed_in.post("/api/auth/logout-all").status_code == 204
    with SessionLocal() as db:
        assert all(s.revoked_at is not None for s in db.scalars(select(AuthSession)))
    assert other.get("/api/auth/me").status_code == 401
    assert signed_in.get("/api/auth/me").status_code == 401


def test_logout_all_requires_sign_in(client):
    assert client.post("/api/auth/logout-all").status_code == 401


def test_bearer_header_authenticates_api_clients(client, signed_in):
    token = make_access_token(_session())
    api = type(client)(client.app)
    assert api.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()["email"] == EMAIL
    assert api.get("/api/auth/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401


def test_access_cookie_outlives_the_jwt(signed_in):
    claims = jwt.decode(signed_in.cookies["bytan_access"], settings().jwt_secret, algorithms=["HS256"],
                        issuer=settings().jwt_issuer)
    assert claims["exp"] - claims["iat"] == settings().access_minutes * 60  # exp still enforces 15 minutes


def test_missing_access_cookie_with_a_refresh_cookie_is_token_expired_then_refresh_works(signed_in):
    signed_in.cookies.delete("bytan_access")
    response = signed_in.get("/api/auth/me")
    assert (response.status_code, response.json()["error"]) == (401, "token_expired")
    assert signed_in.post("/api/auth/refresh").status_code == 204
    assert signed_in.get("/api/auth/me").status_code == 200


def test_missing_both_cookies_is_unauthenticated(client):
    assert client.get("/api/auth/me").json()["error"] == "unauthenticated"


def _replay(client, token: str):
    client.cookies.delete("bytan_refresh")
    client.cookies.set("bytan_refresh", token, domain="testserver.local", path="/api/auth")
    return client.post("/api/auth/refresh")


def test_a_refresh_racing_the_rotation_is_refused_without_revoking_or_clearing_cookies(signed_in):
    first = signed_in.cookies["bytan_refresh"]
    assert signed_in.post("/api/auth/refresh").status_code == 204
    winner = signed_in.cookies["bytan_refresh"]
    response = _replay(signed_in, first)
    assert (response.status_code, response.json()["error"]) == (401, "refresh_invalid")
    assert not response.headers.get_list("set-cookie")
    assert _session().revoked_at is None
    assert _replay(signed_in, winner).status_code == 204  # the token the other tab got still works


def test_two_threads_refreshing_with_one_token_leave_the_session_alive(signed_in):
    from concurrent.futures import ThreadPoolExecutor
    token = signed_in.cookies["bytan_refresh"]

    def refresh():
        other = type(signed_in)(signed_in.app)
        other.cookies.set("bytan_refresh", token, domain="testserver.local", path="/api/auth")
        return other.post("/api/auth/refresh").status_code

    with ThreadPoolExecutor(2) as pool:
        codes = sorted(pool.map(lambda _: refresh(), range(2)))
    assert codes == [204, 401]
    assert _session().revoked_at is None
