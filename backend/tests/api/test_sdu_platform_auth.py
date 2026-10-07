"""BYTAN-78: sign in with SDU Platform. The provider is a mock; no network."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import select, text
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import (
    get_data_source_ceiling,
    get_sdu_platform_http,
    get_sdu_settings,
)
from app.api.routes.sdu_platform_auth import NONCE_COOKIE_NAME
from app.core.config import Settings
from app.core.session import SESSION_COOKIE_NAME
from app.db.base import Base
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod
from app.models.sdu_platform import SduPlatformStateModel, SduPlatformTokenModel
from app.repositories.sdu_platform.http import SduPlatformHttp, token_expiry
from app.services.app_settings import AppSettingsStore
from app.services.sdu_platform_auth import active_platform_token
from tests.accounts import create_account_for_client
from tests.fake_sdu_platform import (
    FAKE_BASE_URL,
    FAKE_CLIENT_ID,
    FAKE_REDIRECT_URI,
    FakePlatform,
    authorize_params,
    make_token,
)

KEY = Fernet.generate_key().decode()
START = "/api/v1/auth/sdu-platform/start"
CALLBACK = "/api/v1/auth/sdu-platform/callback"
FRONTEND = "http://localhost:5173"


def _new_student_id() -> str:
    return "u" + uuid.uuid4().hex[:8]


def _settings(**overrides) -> Settings:
    values = {
        "sdu_session_key": KEY,
        "bytan_data_source": "live",
        "sdu_platform_base_url": FAKE_BASE_URL,
        "sdu_platform_client_id": FAKE_CLIENT_ID,
        "sdu_platform_redirect_uri": FAKE_REDIRECT_URI,
        "sdu_data_cache_ttl_seconds": 0,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def _db(engine):
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)()


@pytest.fixture
def platform(client, test_db_engine):
    def _install(provider: FakePlatform, sign_in_open: bool = True, **overrides) -> Settings:
        settings = _settings(**overrides)
        with _db(test_db_engine) as db:
            AppSettingsStore(db).set_sdu_sign_in_open(sign_in_open)
        fastapi_app.dependency_overrides[get_sdu_settings] = lambda: settings
        fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: "live"
        fastapi_app.dependency_overrides[get_sdu_platform_http] = lambda: (
            SduPlatformHttp.from_settings(settings, provider.transport())
        )
        return settings

    yield _install
    for dep in (get_sdu_settings, get_data_source_ceiling, get_sdu_platform_http):
        fastapi_app.dependency_overrides.pop(dep, None)


def _start(client):
    response = client.get(START, follow_redirects=False)
    assert response.status_code == 302
    location = response.headers["location"]
    return location, authorize_params(location), response


def _redirect_reason(response) -> str:
    assert response.status_code == 302
    location = response.headers["location"]
    assert location.startswith(f"{FRONTEND}/login?")
    return parse_qs(urlsplit(location).query)["reason"][0]


def _callback(client, code: str, state: str):
    return client.get(CALLBACK, params={"code": code, "state": state}, follow_redirects=False)


def _sign_in(client, provider: FakePlatform):
    _, params, _ = _start(client)
    return _callback(client, provider.issue_code(params), params["state"]), params


def _dump_all_tables(engine) -> str:
    chunks = []
    with engine.connect() as conn:
        for table in Base.metadata.sorted_tables:
            for row in conn.execute(text(f'SELECT * FROM "{table.name}"')):
                chunks.append(repr(tuple(row)))
    return "\n".join(chunks)


def test_start_redirects_to_the_provider_with_pkce_and_sets_the_nonce_cookie(client, platform):
    platform(FakePlatform())

    location, params, response = _start(client)

    assert location.startswith(f"{FAKE_BASE_URL}/oauth/authorize?")
    assert params["response_type"] == "code"
    assert params["client_id"] == FAKE_CLIENT_ID
    assert params["redirect_uri"] == FAKE_REDIRECT_URI
    assert params["scope"] == "data:read"
    assert params["code_challenge_method"] == "S256"
    assert params["state"] and params["code_challenge"]
    cookie = response.headers["set-cookie"]
    assert NONCE_COOKIE_NAME in cookie
    assert "httponly" in cookie.lower()
    assert "Max-Age=600" in cookie


def test_happy_path_signs_in_and_stores_only_an_encrypted_token(client, test_db_engine, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid)
    settings = platform(provider)

    response, _ = _sign_in(client, provider)

    assert response.status_code == 302
    assert response.headers["location"] == f"{FRONTEND}/"
    assert client.cookies.get(SESSION_COOKIE_NAME)
    assert client.get("/api/v1/auth/me").json()["email"] == f"{sid}@stu.sdu.edu.kz"
    with _db(test_db_engine) as db:
        account = db.execute(
            select(AccountModel).where(AccountModel.email == f"{sid}@stu.sdu.edu.kz")
        ).scalar_one()
        assert account.auth_method == AuthMethod.SDU.value
        row = db.execute(
            select(SduPlatformTokenModel).where(SduPlatformTokenModel.account_id == account.id)
        ).scalar_one()
        assert row.encrypted_token != provider.token
        assert active_platform_token(db, account, settings) == provider.token
    assert provider.token not in _dump_all_tables(test_db_engine)


def test_a_repeat_sign_in_replaces_the_stored_token(client, test_db_engine, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid)
    platform(provider)

    _sign_in(client, provider)
    provider.token = make_token()
    _sign_in(client, provider)

    with _db(test_db_engine) as db:
        account = db.execute(
            select(AccountModel).where(AccountModel.email == f"{sid}@stu.sdu.edu.kz")
        ).scalar_one()
        rows = db.execute(
            select(SduPlatformTokenModel).where(SduPlatformTokenModel.account_id == account.id)
        ).all()
        assert len(rows) == 1


def test_a_replayed_state_is_refused(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    _, params, _ = _start(client)
    code = provider.issue_code(params)
    assert _callback(client, code, params["state"]).headers["location"] == f"{FRONTEND}/"

    replay = _callback(client, provider.issue_code(params), params["state"])

    assert _redirect_reason(replay) == "sdu_platform_state_invalid"


def test_a_wrong_cookie_nonce_is_refused_and_leaves_the_state_usable(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    _, params, _ = _start(client)
    right = client.cookies.get(NONCE_COOKIE_NAME)
    # Replace rather than add: a second same-named cookie with another domain makes which one
    # httpx sends version-dependent.
    client.cookies.clear()
    client.cookies.set(NONCE_COOKIE_NAME, "someone-elses-nonce", path="/api/v1/auth/sdu-platform")

    refused = _callback(client, provider.issue_code(params), params["state"])

    assert _redirect_reason(refused) == "sdu_platform_state_invalid"
    assert SESSION_COOKIE_NAME not in client.cookies
    client.cookies.clear()
    client.cookies.set(NONCE_COOKIE_NAME, right, path="/api/v1/auth/sdu-platform")
    assert _callback(client, provider.issue_code(params), params["state"]).headers["location"] == (
        f"{FRONTEND}/"
    )


def test_a_missing_cookie_nonce_is_refused(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    _, params, _ = _start(client)
    client.cookies.clear()

    refused = _callback(client, provider.issue_code(params), params["state"])

    assert _redirect_reason(refused) == "sdu_platform_state_invalid"


def test_an_unknown_state_is_refused(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    _start(client)

    refused = _callback(client, "code", "made-up-state")

    assert _redirect_reason(refused) == "sdu_platform_state_invalid"


def test_an_expired_state_is_refused(client, test_db_engine, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    _, params, _ = _start(client)
    with _db(test_db_engine) as db:
        row = db.get(SduPlatformStateModel, params["state"])
        row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()

    refused = _callback(client, provider.issue_code(params), params["state"])

    assert _redirect_reason(refused) == "sdu_platform_state_invalid"
    assert SESSION_COOKIE_NAME not in client.cookies


def test_the_providers_access_denied_goes_back_to_login(client, platform):
    platform(FakePlatform())
    _start(client)

    response = client.get(CALLBACK, params={"error": "access_denied"}, follow_redirects=False)

    assert _redirect_reason(response) == "sdu_platform_denied"


def test_any_other_provider_error_is_a_generic_failure(client, platform):
    platform(FakePlatform())

    response = client.get(CALLBACK, params={"error": "server_error"}, follow_redirects=False)

    assert _redirect_reason(response) == "sdu_platform_failed"


def test_a_callback_without_a_code_fails(client, platform):
    platform(FakePlatform())
    _, params, _ = _start(client)

    response = client.get(CALLBACK, params={"state": params["state"]}, follow_redirects=False)

    assert _redirect_reason(response) == "sdu_platform_failed"


def test_a_token_endpoint_failure_is_a_failed_sign_in(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    provider.token_status = 400

    response, _ = _sign_in(client, provider)

    assert _redirect_reason(response) == "sdu_platform_failed"
    assert SESSION_COOKIE_NAME not in client.cookies


def test_an_unreachable_provider_is_a_failed_sign_in(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    provider.down = True

    response, _ = _sign_in(client, provider)

    assert _redirect_reason(response) == "sdu_platform_failed"


def test_an_auth_me_failure_is_a_failed_sign_in(client, platform):
    provider = FakePlatform(_new_student_id())
    platform(provider)
    provider.me_status = 500

    response, _ = _sign_in(client, provider)

    assert _redirect_reason(response) == "sdu_platform_failed"
    assert SESSION_COOKIE_NAME not in client.cookies


def test_a_closed_toggle_refuses_a_student_after_auth_me(client, test_db_engine, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid)
    platform(provider, sign_in_open=False)

    response, _ = _sign_in(client, provider)

    assert _redirect_reason(response) == "sdu_sign_in_closed"
    assert SESSION_COOKIE_NAME not in client.cookies
    with _db(test_db_engine) as db:
        assert (
            db.execute(
                select(AccountModel).where(AccountModel.email == f"{sid}@stu.sdu.edu.kz")
            ).scalar_one_or_none()
            is None
        )


def test_a_closed_toggle_still_admits_an_admin(client, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid)
    platform(provider, sign_in_open=False, bytan_admin_student_ids=sid)

    response, _ = _sign_in(client, provider)

    assert response.headers["location"] == f"{FRONTEND}/"
    assert client.get("/api/v1/auth/me").json()["is_admin"] is True


def test_an_sdu_account_created_before_the_portal_was_removed_is_reused(
    client, test_db_engine, platform
):
    sid = _new_student_id()
    with _db(test_db_engine) as db:
        db.add(
            AccountModel(
                id="legacyportalacct",
                email=f"{sid}@stu.sdu.edu.kz",
                password_hash=None,
                auth_method=AuthMethod.SDU.value,
            )
        )
        db.commit()
    provider = FakePlatform(sid)
    platform(provider)

    response, _ = _sign_in(client, provider)

    assert response.headers["location"] == f"{FRONTEND}/"
    assert client.get("/api/v1/auth/me").json()["id"] == "legacyportalacct"
    with _db(test_db_engine) as db:
        token_row = db.execute(
            select(SduPlatformTokenModel).where(
                SduPlatformTokenModel.account_id == "legacyportalacct"
            )
        ).scalar_one()
        assert token_row is not None


def test_a_local_account_on_that_address_is_a_conflict(client, platform):
    sid = _new_student_id()
    create_account_for_client(client, f"{sid}@stu.sdu.edu.kz", "correct-horse")
    client.cookies.clear()
    provider = FakePlatform(sid)
    platform(provider)

    response, _ = _sign_in(client, provider)

    assert _redirect_reason(response) == "local_account_exists"
    assert SESSION_COOKIE_NAME not in client.cookies


@pytest.mark.parametrize(
    "overrides",
    [
        {"sdu_platform_client_id": ""},
        {"sdu_session_key": ""},
        {"bytan_data_source": "fixture"},
    ],
)
def test_start_is_unavailable_without_configuration(client, platform, overrides):
    provider = FakePlatform()
    settings = platform(provider, **overrides)
    fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: settings.bytan_data_source

    response = client.get(START, follow_redirects=False)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "sdu_platform_unavailable"
    assert provider.requests == []


def test_the_callback_is_unavailable_without_configuration(client, platform):
    platform(FakePlatform(), sdu_platform_client_id="")

    response = _callback(client, "code", "state")

    assert _redirect_reason(response) == "sdu_platform_unavailable"


def test_token_expiry_reads_exp_without_verifying_and_falls_back_to_thirty_days():
    now = datetime.now(timezone.utc)

    assert abs((token_expiry(make_token(3600), now) - now).total_seconds() - 3600) < 5
    for junk in ("not-a-jwt", "a.b.c", make_token(-60)):
        assert abs((token_expiry(junk, now) - now).days - 30) <= 0


def _account_by_number(engine, number):
    with _db(engine) as db:
        return db.execute(
            select(AccountModel).where(AccountModel.sdu_student_number == number)
        ).scalar_one_or_none()


def test_the_real_sdu_edu_kz_address_becomes_the_account_email(client, test_db_engine, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid, email=f"Fake.{sid}@SDU.edu.kz")
    platform(provider)

    response, _ = _sign_in(client, provider)

    assert response.headers["location"] == f"{FRONTEND}/"
    assert client.get("/api/v1/auth/me").json()["email"] == f"fake.{sid}@sdu.edu.kz"
    assert _account_by_number(test_db_engine, sid).auth_method == AuthMethod.SDU.value


def test_a_stu_address_is_kept_as_given(client, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid, email=f"fake.{sid}@stu.sdu.edu.kz")
    platform(provider)

    _sign_in(client, provider)

    assert client.get("/api/v1/auth/me").json()["email"] == f"fake.{sid}@stu.sdu.edu.kz"


@pytest.mark.parametrize(
    "email",
    [
        None,
        "",
        "fake@example.com",
        "not-an-email",
        "x@evilsdu.edu.kz",
        "x@foo.sdu.edu.kz",
        "a@b@sdu.edu.kz",
    ],
)
def test_a_missing_or_foreign_email_falls_back_to_the_built_address(
    client, platform, caplog, email
):
    sid = _new_student_id()
    provider = FakePlatform(sid, email=email)
    platform(provider)

    with caplog.at_level("INFO"):
        response, _ = _sign_in(client, provider)

    assert response.headers["location"] == f"{FRONTEND}/"
    assert client.get("/api/v1/auth/me").json()["email"] == f"{sid}@stu.sdu.edu.kz"
    assert "sdu_email_fallback_used" in caplog.text
    assert sid not in caplog.text


def test_an_account_made_with_the_built_address_is_reused_and_corrected(
    client, test_db_engine, platform
):
    sid = _new_student_id()
    first = FakePlatform(sid)
    platform(first)
    _sign_in(client, first)
    original = _account_by_number(test_db_engine, sid)
    client.cookies.clear()
    second = FakePlatform(sid, email=f"fake.{sid}@sdu.edu.kz")
    platform(second)

    response, _ = _sign_in(client, second)

    assert response.headers["location"] == f"{FRONTEND}/"
    again = _account_by_number(test_db_engine, sid)
    assert again.id == original.id
    assert again.email == f"fake.{sid}@sdu.edu.kz"


def test_the_account_email_follows_a_change_at_sdu(client, test_db_engine, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid, email=f"old.{sid}@sdu.edu.kz")
    platform(provider)
    _sign_in(client, provider)
    client.cookies.clear()
    provider.email = f"new.{sid}@stu.sdu.edu.kz"

    _sign_in(client, provider)

    assert _account_by_number(test_db_engine, sid).email == f"new.{sid}@stu.sdu.edu.kz"


def test_an_email_owned_by_another_sdu_account_is_refused(client, test_db_engine, platform):
    first_id, second_id = _new_student_id(), _new_student_id()
    shared = f"fake.{first_id}@sdu.edu.kz"
    one = FakePlatform(first_id, email=shared)
    platform(one)
    _sign_in(client, one)
    client.cookies.clear()
    two = FakePlatform(second_id, email=shared)
    platform(two)

    response, _ = _sign_in(client, two)

    assert _redirect_reason(response) == "sdu_email_conflict"
    assert SESSION_COOKIE_NAME not in client.cookies
    assert _account_by_number(test_db_engine, second_id) is None
    assert _account_by_number(test_db_engine, first_id).email == shared


def test_a_changed_email_that_collides_with_another_sdu_account_is_refused(
    client, test_db_engine, platform
):
    first_id, second_id = _new_student_id(), _new_student_id()
    one = FakePlatform(first_id, email=f"fake.{first_id}@sdu.edu.kz")
    platform(one)
    _sign_in(client, one)
    client.cookies.clear()
    two = FakePlatform(second_id, email=f"fake.{second_id}@sdu.edu.kz")
    platform(two)
    _sign_in(client, two)
    client.cookies.clear()
    two.email = f"fake.{first_id}@sdu.edu.kz"

    response, _ = _sign_in(client, two)

    assert _redirect_reason(response) == "sdu_email_conflict"
    assert _account_by_number(test_db_engine, second_id).email == f"fake.{second_id}@sdu.edu.kz"


def test_a_real_email_owned_by_a_local_account_keeps_local_account_exists(client, platform):
    sid = _new_student_id()
    address = f"fake.{sid}@sdu.edu.kz"
    create_account_for_client(client, address, "correct-horse")
    client.cookies.clear()
    provider = FakePlatform(sid, email=address)
    platform(provider)

    response, _ = _sign_in(client, provider)

    assert _redirect_reason(response) == "local_account_exists"


@pytest.mark.parametrize("email", [None, "fake@example.com"])
def test_a_missing_email_keeps_the_real_address_of_an_existing_account(
    client, test_db_engine, platform, email
):
    sid = _new_student_id()
    provider = FakePlatform(sid, email=f"fake.{sid}@sdu.edu.kz")
    platform(provider)
    _sign_in(client, provider)
    client.cookies.clear()
    provider.email = email

    response, _ = _sign_in(client, provider)

    assert response.headers["location"] == f"{FRONTEND}/"
    assert _account_by_number(test_db_engine, sid).email == f"fake.{sid}@sdu.edu.kz"


def test_an_sdu_account_without_a_number_is_adopted_by_its_address(
    client, test_db_engine, platform
):
    sid = _new_student_id()
    address = f"fake.{sid}@sdu.edu.kz"
    with _db(test_db_engine) as db:
        db.add(
            AccountModel(
                id="legacynonumber",
                email=address,
                password_hash=None,
                auth_method=AuthMethod.SDU.value,
            )
        )
        db.commit()
    provider = FakePlatform(sid, email=address)
    platform(provider)

    response, _ = _sign_in(client, provider)

    assert response.headers["location"] == f"{FRONTEND}/"
    adopted = _account_by_number(test_db_engine, sid)
    assert adopted.id == "legacynonumber"
    assert adopted.email == address


def test_every_sign_in_refreshes_the_stored_name_from_the_platform(
    client, test_db_engine, platform
):
    sid = _new_student_id()
    provider = FakePlatform(sid)
    provider.fullname = "Fake Student"
    platform(provider)

    _sign_in(client, provider)
    assert client.get("/api/v1/auth/me").json()["first_name"] == "Fake Student"

    provider.fullname = "Fake Renamed"
    _sign_in(client, provider)
    body = client.get("/api/v1/auth/me").json()
    assert (body["first_name"], body["last_name"]) == ("Fake Renamed", None)


def test_a_sign_in_without_a_fullname_keeps_the_stored_one(client, platform):
    sid = _new_student_id()
    provider = FakePlatform(sid)
    provider.fullname = "Fake Student"
    platform(provider)
    _sign_in(client, provider)

    provider.fullname = None
    _sign_in(client, provider)

    assert client.get("/api/v1/auth/me").json()["first_name"] == "Fake Student"


def test_sdu_registration_tools_read_the_oauth_students_data_without_identity(client, platform):
    from tests.fake_sdu_platform import course_row, section_node

    provider = FakePlatform(_new_student_id(), fullname="Private Student Name")
    provider.courses_body = {
        "courses": [
            course_row("CSS 105", grade="A", passed=True, sections_action=None),
            course_row("INF 271", semester=3),
        ]
    }
    provider.sections_body = {
        "INF 271": {
            "courses": [
                section_node("INF 271", "1", "N"),
                section_node("INF 271", "1", "P", schedule="Вт 10:00–10:50"),
            ]
        }
    }
    platform(provider)
    _sign_in(client, provider)
    context_response = client.get("/api/v1/registration/context")
    assert context_response.status_code == 200
    context = context_response.json()
    assert context["source"] == "sdu"
    assert context["student"]["passed_codes"] == ["CSS105"]
    assert [course["code"] for course in context["offered_courses"]] == ["INF271"]
    assert context["prerequisites_known"] is False
    assert "credit_limit_known" not in context["student"]
    assert "credit_limit" not in {gap["field"] for gap in context["missing_data"]}
    for private in (provider.student_id, provider.fullname, provider.token, "CSS 105", "grade"):
        assert private not in context_response.text
    tool = client.post(
        "/api/v1/registration/tools",
        json={"name": "get_course_details", "arguments": {"course_code": "INF 271"}},
    ).json()
    assert tool["status"] == "ok"
    assert tool["data"]["course"]["code"] == "INF271"
    verdict = client.post(
        "/api/v1/registration/tools",
        json={"name": "check_eligibility", "arguments": {"course_code": "INF271"}},
    ).json()
    assert verdict["status"] == "insufficient_data"
    provider.data_status = 401
    denied = client.get("/api/v1/registration/context")
    assert denied.status_code == 401
    assert denied.json()["error"]["code"] == "sdu_session_expired"
