"""BYTAN-73: sign in with the SDU portal. The portal is a mock; no network."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import get_data_source_ceiling, get_sdu_settings
from app.api.dependencies.sdu import get_portal_http
from app.core.config import Settings
from app.core.session import SESSION_COOKIE_NAME
from app.core.session_crypto import SessionCipher
from app.db.base import Base
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod
from app.models.portal import PortalChallengeModel, PortalSessionModel
from app.repositories.sdu.portal.http import PortalHttp
from app.services.app_settings import AppSettingsStore
from app.services.sdu_auth import (
    SduAuthService,
    active_portal_session,
    find_or_create_sdu_account,
)
from tests.accounts import create_account_for_client

from ..repositories.sdu.portal.fake_portal import FakePortal

PASSWORD = "S3cret-portal-pw!"
KEY = Fernet.generate_key().decode()


def _new_student_id() -> str:
    return "u" + uuid.uuid4().hex[:8]


def _settings(**overrides) -> Settings:
    values = {"sdu_session_key": KEY, "bytan_data_source": "live"}
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.fixture
def sdu(client, test_db_engine):
    """Wire a fake portal and the live ceiling into the app; returns a builder."""

    state = {}

    def _install(
        portal: FakePortal,
        settings: Settings = None,
        ceiling: str = "live",
        sign_in_open: bool = True,
    ):
        settings = settings or _settings()
        with _db(test_db_engine) as db:
            AppSettingsStore(db).set_sdu_sign_in_open(sign_in_open)
        state["settings"] = settings
        fastapi_app.dependency_overrides[get_sdu_settings] = lambda: settings
        fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: ceiling
        fastapi_app.dependency_overrides[get_portal_http] = lambda: PortalHttp.from_settings(
            settings, portal.transport()
        )
        return settings

    yield _install
    for dep in (get_sdu_settings, get_data_source_ceiling, get_portal_http):
        fastapi_app.dependency_overrides.pop(dep, None)


def _db(engine):
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)()


def _dump_all_tables(engine) -> str:
    chunks = []
    with engine.connect() as conn:
        for table in Base.metadata.sorted_tables:
            for row in conn.execute(text(f'SELECT * FROM "{table.name}"')):
                chunks.append(repr(tuple(row)))
    return "\n".join(chunks)


def _login(client, student_id, password=PASSWORD):
    return client.post(
        "/api/v1/auth/sdu/login", json={"student_id": student_id, "password": password}
    )


def _verify(client, challenge_id, student_id, code="123456", password=PASSWORD):
    return client.post(
        "/api/v1/auth/sdu/verify",
        json={
            "challenge_id": challenge_id,
            "student_id": student_id,
            "password": password,
            "code": code,
        },
    )


def test_scenario_1_no_2fa_signs_in_and_stores_an_encrypted_session(client, test_db_engine, sdu):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD)
    sdu(portal)

    response = _login(client, sid)

    assert response.status_code == 200
    body = response.json()
    assert body["requires_2fa"] is False
    assert body["account"]["email"] == f"{sid}@stu.sdu.edu.kz"
    assert client.cookies.get(SESSION_COOKIE_NAME)
    assert client.get("/api/v1/auth/me").json()["email"] == f"{sid}@stu.sdu.edu.kz"

    with _db(test_db_engine) as db:
        account = db.execute(
            select(AccountModel).where(AccountModel.email == body["account"]["email"])
        ).scalar_one()
        assert account.auth_method == AuthMethod.SDU.value
        assert account.password_hash is None
        row = db.execute(
            select(PortalSessionModel).where(PortalSessionModel.account_id == account.id)
        ).scalar_one()
        assert row.encrypted_phpsessid not in portal.live
        assert active_portal_session(db, account, _settings()) in portal.live

    assert PASSWORD not in _dump_all_tables(test_db_engine)


def test_a_repeat_sign_in_reuses_the_account_and_replaces_the_session(client, test_db_engine, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD))

    first = _login(client, sid).json()["account"]["id"]
    second = _login(client, sid).json()["account"]["id"]

    assert first == second
    with _db(test_db_engine) as db:
        rows = db.execute(
            select(PortalSessionModel).where(PortalSessionModel.account_id == first)
        ).all()
        assert len(rows) == 1


def test_scenario_2_two_factor_flow_signs_in_after_the_code(client, test_db_engine, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD, twofa=True))

    step1 = _login(client, sid)

    assert step1.status_code == 200
    assert step1.json()["requires_2fa"] is True
    assert step1.json()["account"] is None
    assert SESSION_COOKIE_NAME not in client.cookies
    challenge_id = step1.json()["challenge_id"]

    step2 = _verify(client, challenge_id, sid)

    assert step2.status_code == 200
    assert step2.json()["email"] == f"{sid}@stu.sdu.edu.kz"
    assert client.cookies.get(SESSION_COOKIE_NAME)
    assert PASSWORD not in _dump_all_tables(test_db_engine)


def test_scenario_2_wrong_code_is_the_generic_error_and_the_challenge_is_spent(client, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD, twofa=True))
    challenge_id = _login(client, sid).json()["challenge_id"]

    wrong = _verify(client, challenge_id, sid, code="000000")
    retry = _verify(client, challenge_id, sid)

    assert wrong.status_code == 401
    assert wrong.json()["error"]["code"] == "invalid_credentials"
    assert retry.status_code == 401
    assert retry.json()["error"]["code"] == "invalid_credentials"
    assert SESSION_COOKIE_NAME not in client.cookies


def test_a_challenge_is_single_use(client, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD, twofa=True))
    challenge_id = _login(client, sid).json()["challenge_id"]

    assert _verify(client, challenge_id, sid).status_code == 200
    replay = _verify(client, challenge_id, sid)

    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "invalid_credentials"


def test_an_expired_challenge_is_the_generic_error(client, test_db_engine, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD, twofa=True))
    challenge_id = _login(client, sid).json()["challenge_id"]
    with _db(test_db_engine) as db:
        row = db.get(PortalChallengeModel, challenge_id)
        row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()

    response = _verify(client, challenge_id, sid)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_a_challenge_is_bound_to_its_student(client, test_db_engine, sdu):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD, twofa=True)
    sdu(portal)
    challenge_id = _login(client, sid).json()["challenge_id"]

    response = _verify(client, challenge_id, _new_student_id())

    assert response.status_code == 401
    with _db(test_db_engine) as db:
        row = db.execute(select(PortalChallengeModel)).scalars().all()
        assert all(sid not in r.student_hash for r in row)


def test_unknown_challenge_is_the_generic_error(client, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD, twofa=True))

    response = _verify(client, "does-not-exist", sid)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_scenario_3_wrong_credentials_store_nothing(client, test_db_engine, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD))

    response = _login(client, sid, password="not-the-password")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"
    assert SESSION_COOKIE_NAME not in client.cookies
    with _db(test_db_engine) as db:
        assert (
            db.execute(
                select(AccountModel).where(AccountModel.email == f"{sid}@stu.sdu.edu.kz")
            ).first()
            is None
        )
    assert "not-the-password" not in _dump_all_tables(test_db_engine)


def test_scenario_4_an_expired_portal_session_answers_401_without_relogin(
    client, test_db_engine, sdu
):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD)
    sdu(portal)
    _login(client, sid)
    # The live session reaches the portal; this fake serves no course pages, hence 503.
    assert client.get("/api/v1/courses").status_code == 503
    with _db(test_db_engine) as db:
        for row in db.execute(select(PortalSessionModel)).scalars():
            row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    requests_before = len(portal.requests)

    response = client.get("/api/v1/courses")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"
    assert len(portal.requests) == requests_before


def test_scenario_5_fixture_deployment_refuses_both_endpoints(client, sdu):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD)
    sdu(portal, ceiling="fixture")

    login = _login(client, sid)
    verify = _verify(client, "x", sid)

    for response in (login, verify):
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "sdu_source_disabled"
    assert portal.requests == []


def test_scenario_5_local_door_still_works_under_fixture(client, sdu):
    sdu(FakePortal("x", "y"), ceiling="fixture")
    email = f"{_new_student_id()}@sdu.edu.kz"
    create_account_for_client(client, email, "correct-horse")

    response = client.post("/api/v1/auth/login", json={"email": email, "password": "correct-horse"})

    assert response.status_code == 200


def test_a_local_account_with_the_same_email_is_a_409_and_is_not_merged(
    client, test_db_engine, sdu
):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD))
    with _db(test_db_engine) as db:
        db.add(AccountModel(id=uuid.uuid4().hex, email=f"{sid}@stu.sdu.edu.kz", password_hash="h"))
        db.commit()

    response = _login(client, sid)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "local_account_exists"
    assert SESSION_COOKIE_NAME not in client.cookies
    with _db(test_db_engine) as db:
        account = db.execute(
            select(AccountModel).where(AccountModel.email == f"{sid}@stu.sdu.edu.kz")
        ).scalar_one()
        assert account.auth_method == AuthMethod.LOCAL.value
        assert (
            db.execute(
                select(PortalSessionModel).where(PortalSessionModel.account_id == account.id)
            ).first()
            is None
        )


@pytest.mark.parametrize("step", ["login", "verify"])
def test_an_unreachable_portal_is_a_503(client, sdu, step):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD, twofa=True)
    sdu(portal)
    challenge_id = _login(client, sid).json()["challenge_id"]
    portal.down = True

    response = _login(client, sid) if step == "login" else _verify(client, challenge_id, sid)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "data_unavailable"


@pytest.mark.parametrize("key", ["", "not-a-fernet-key"])
def test_a_missing_or_invalid_fernet_key_fails_clearly(client, sdu, key):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD)
    sdu(portal, settings=_settings(sdu_session_key=key))

    response = _login(client, sid)

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "sdu_session_key_missing"
    assert portal.requests == []


def test_malformed_student_id_is_rejected_before_the_portal(client, sdu):
    portal = FakePortal("x", "y")
    sdu(portal)

    response = _login(client, "a@b.c")

    assert response.status_code == 422
    assert portal.requests == []


def test_a_200_maintenance_page_is_not_a_sign_in(client, test_db_engine, sdu):
    sid = _new_student_id()
    sdu(FakePortal(sid, PASSWORD, maintenance=True))

    response = _login(client, sid)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_credentials"
    assert SESSION_COOKIE_NAME not in client.cookies
    with _db(test_db_engine) as db:
        email = f"{sid}@stu.sdu.edu.kz"
        assert db.execute(select(AccountModel).where(AccountModel.email == email)).first() is None


@pytest.mark.parametrize(
    "path,body",
    [
        ("/api/v1/auth/sdu/login", {"password": PASSWORD}),
        ("/api/v1/auth/sdu/verify", {"student_id": "u1", "password": PASSWORD}),
        ("/api/v1/auth/sdu/verify", {"student_id": "a@b", "password": PASSWORD, "code": "1"}),
        ("/api/v1/auth/login", {"password": PASSWORD}),
        ("/api/v1/auth/login", {"email": "not-an-email", "password": PASSWORD}),
        ("/api/v1/auth/register", {"email": "x", "password": PASSWORD}),
    ],
)
def test_a_422_never_echoes_the_password(client, path, body):
    response = client.post(path, json=body)

    assert response.status_code == 422
    assert PASSWORD not in response.text
    for error in response.json()["detail"]:
        assert set(error) == {"loc", "msg", "type"}


def _service(test_db_engine, portal, settings=None):
    settings = settings or _settings()
    AppSettingsStore(_db(test_db_engine)).set_sdu_sign_in_open(True)
    return SduAuthService(
        _db(test_db_engine),
        PortalHttp.from_settings(settings, portal.transport()),
        settings,
        "live",
    )


def test_a_challenge_can_be_consumed_only_once_even_before_the_portal_answers(test_db_engine):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD, twofa=True)
    cipher = SessionCipher(KEY)
    first = _service(test_db_engine, portal)
    challenge_id = first.login(sid, PASSWORD).challenge_id

    won = first._consume_challenge(challenge_id, sid, cipher)
    lost = _service(test_db_engine, portal)._consume_challenge(challenge_id, sid, cipher)

    assert won is not None
    assert lost is None


def test_a_wrong_student_cannot_burn_someone_elses_challenge(test_db_engine):
    sid = _new_student_id()
    portal = FakePortal(sid, PASSWORD, twofa=True)
    service = _service(test_db_engine, portal)
    challenge_id = service.login(sid, PASSWORD).challenge_id

    assert service._consume_challenge(challenge_id, _new_student_id(), SessionCipher(KEY)) is None
    assert service._consume_challenge(challenge_id, sid, SessionCipher(KEY)) is not None


def test_a_concurrent_double_sign_in_retries_instead_of_failing(test_db_engine, monkeypatch):
    sid = _new_student_id()
    service = _service(test_db_engine, FakePortal(sid, PASSWORD))
    account = find_or_create_sdu_account(service._session, sid)
    real_commit = service._session.commit
    calls = {"n": 0}

    def flaky_commit():
        calls["n"] += 1
        if calls["n"] == 1:
            raise IntegrityError("insert", {}, Exception("unique(account_id)"))
        real_commit()

    monkeypatch.setattr(service._session, "commit", flaky_commit)

    service._complete(sid, "sess-x", SessionCipher(KEY))

    with _db(test_db_engine) as db:
        rows = db.execute(
            select(PortalSessionModel).where(PortalSessionModel.account_id == account.id)
        ).all()
        assert len(rows) == 1
