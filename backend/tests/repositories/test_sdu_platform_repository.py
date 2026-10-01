"""BYTAN-78: SDU Platform's read-only API mapped to domain models, from synthetic responses."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from cryptography.fernet import Fernet
from sqlalchemy.orm import sessionmaker

from app.api.dependencies.data_source import (
    get_data_source_ceiling,
    get_sdu_platform_http,
    get_sdu_settings,
)
from app.core.config import Settings
from app.core.errors import DataUnavailableError, SduSessionExpiredError
from app.core.session import SESSION_COOKIE_NAME, create_session_token
from app.core.session_crypto import SessionCipher
from app.domain.models import SectionKind, Weekday
from app.main import app as fastapi_app
from app.models.account import AccountModel, AuthMethod, new_account_id
from app.models.portal import PortalSessionModel
from app.models.sdu_platform import SduPlatformTokenModel
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.repository import SduPlatformRepository, map_sections
from tests.fake_sdu_platform import (
    FAKE_BASE_URL,
    FAKE_CLIENT_ID,
    FakePlatform,
    course_row,
    section_node,
)


def _repository(provider: FakePlatform) -> SduPlatformRepository:
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    return SduPlatformRepository(http, provider.token)


def _provider() -> FakePlatform:
    provider = FakePlatform()
    provider.courses_body = {
        "total": 3,
        "passed": 1,
        "not_passed": 2,
        "courses": [
            course_row("CSS 105", semester=1, grade="A-", passed=True, sections_action=None),
            course_row("INF 271", semester=3),
            course_row("INF 3XX", semester=4, course_type="elective", sections_action=None),
        ],
    }
    provider.sections_body = {
        "INF 271": {
            "courses": [
                section_node(
                    "INF 271",
                    "1",
                    "N",
                    labs=[section_node("INF 271", "1", "L", schedule="Вт 14:30–15:20")],
                ),
                section_node(
                    "INF 271", "2", "P", quota=25, stud_count=25, teacher=None, teacher_name=None
                ),
            ],
            "electiveGroups": [],
        }
    }
    return provider


def test_courses_and_the_student_come_through_the_transcript_parser():
    repository = _repository(_provider())

    catalog = repository.catalog()
    student = repository.default_student()

    assert set(catalog.courses) == {"CSS105", "INF271"}
    assert catalog.courses["INF271"].credits == 3
    assert [c.code for c in student.completed] == ["CSS105"]
    assert student.completed[0].passed is True
    assert student.study_plan == ("INF271",)
    assert student.credit_limit is None
    assert student.year == 1


def test_sections_are_mapped_with_labs_slots_teacher_and_fullness():
    catalog = _repository(_provider()).catalog()

    sections = catalog.sections
    assert set(sections) == {"INF271-1N", "INF271-1L", "INF271-2P"}
    lecture = sections["INF271-1N"]
    assert lecture.kind is SectionKind.LECTURE
    assert lecture.instructor == "A. Teacher"
    assert (lecture.capacity, lecture.enrolled) == (30, 10)
    assert [slot.weekday for slot in lecture.slots] == [Weekday.MONDAY, Weekday.MONDAY]
    assert sections["INF271-1L"].slots[0].weekday is Weekday.TUESDAY
    full = sections["INF271-2P"]
    assert full.capacity == full.enrolled == 25
    assert full.instructor is None


def test_a_course_the_provider_has_no_sections_for_is_left_without_sections():
    provider = _provider()
    provider.sections_body = {}

    assert _repository(provider).catalog().sections == {}


def test_the_load_is_cached_for_the_request():
    provider = _provider()
    repository = _repository(provider)

    repository.catalog()
    repository.default_student()
    repository.catalog()

    assert [r.url.path for r in provider.requests].count("/api/student-courses") == 1


def test_the_bearer_token_is_sent_to_both_data_routes():
    provider = _provider()
    _repository(provider).catalog()

    assert {r.headers["authorization"] for r in provider.requests} == {f"Bearer {provider.token}"}
    assert {r.url.path for r in provider.requests} == {
        "/api/student-courses",
        "/api/courses/sections/INF 271",
    }


@pytest.mark.parametrize("body", [{}, {"courses": []}, {"courses": "x"}, [], "garbage"])
def test_an_empty_or_garbage_course_list_fails_loudly(body):
    provider = _provider()
    provider.courses_body = body

    with pytest.raises(DataUnavailableError):
        _repository(provider).catalog()


def test_a_row_the_parser_cannot_read_fails_loudly():
    provider = _provider()
    provider.courses_body = {"courses": [course_row("INF 271", course_type="wat")]}

    with pytest.raises(DataUnavailableError):
        _repository(provider).catalog()


def test_unreadable_sections_fail_loudly():
    provider = _provider()
    provider.sections_body["INF 271"] = {"courses": [section_node("INF 271", "1", "Z")]}

    with pytest.raises(DataUnavailableError):
        _repository(provider).catalog()


@pytest.mark.parametrize("status", [401, 403])
def test_a_rejected_token_means_sign_in_again(status):
    provider = _provider()
    provider.data_status = status

    with pytest.raises(SduSessionExpiredError):
        _repository(provider).catalog()


def test_a_provider_outage_is_data_unavailable():
    provider = _provider()
    provider.down = True

    with pytest.raises(DataUnavailableError):
        _repository(provider).catalog()


def test_map_sections_back_to_back_slots_and_missing_schedule():
    sections = map_sections(
        {"courses": [section_node("INF 271", "1", "N", schedule="Пн 09:00–09:50; Пн 09:50–10:40")]}
    )
    assert len(sections[0].slots) == 2
    assert (
        map_sections({"courses": [section_node("INF 271", "1", "N", schedule=None)]})[0].slots == ()
    )


def _make_sdu_account(engine) -> str:
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)
    account_id = new_account_id()
    with factory() as session:
        session.add(
            AccountModel(
                id=account_id,
                email=f"{account_id}@stu.sdu.edu.kz",
                password_hash=None,
                auth_method=AuthMethod.SDU.value,
            )
        )
        session.commit()
    return account_id


@pytest.fixture
def wired(client, test_db_engine):
    key = Fernet.generate_key().decode()
    settings = Settings(
        _env_file=None,
        sdu_session_key=key,
        bytan_data_source="live",
        sdu_platform_client_id=FAKE_CLIENT_ID,
    )
    provider = _provider()
    fastapi_app.dependency_overrides[get_sdu_settings] = lambda: settings
    fastapi_app.dependency_overrides[get_data_source_ceiling] = lambda: "live"
    fastapi_app.dependency_overrides[get_sdu_platform_http] = lambda: SduPlatformHttp(
        FAKE_BASE_URL, provider.transport()
    )
    factory = sessionmaker(
        bind=test_db_engine, autoflush=False, expire_on_commit=False, future=True
    )

    def sign_in(with_token: bool, expires_in: timedelta = timedelta(days=1), portal: bool = False):
        account_id = _make_sdu_account(test_db_engine)
        with factory() as session:
            cipher = SessionCipher(key)
            if with_token:
                session.add(
                    SduPlatformTokenModel(
                        account_id=account_id,
                        encrypted_token=cipher.encrypt(provider.token),
                        expires_at=datetime.now(timezone.utc) + expires_in,
                    )
                )
            if portal:
                session.add(
                    PortalSessionModel(
                        account_id=account_id,
                        encrypted_phpsessid=cipher.encrypt("fake-portal-session"),
                        expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
                    )
                )
            session.commit()
        client.cookies.set(SESSION_COOKIE_NAME, create_session_token(account_id))

    yield provider, sign_in
    for dep in (get_sdu_settings, get_data_source_ceiling, get_sdu_platform_http):
        fastapi_app.dependency_overrides.pop(dep, None)


def test_an_sdu_account_with_a_platform_token_reads_through_the_platform(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True, portal=True)

    response = client.get("/api/v1/courses")

    assert response.status_code == 200
    assert {c["code"] for c in response.json()["items"]} == {"CSS105", "INF271"}
    assert any(r.url.path == "/api/student-courses" for r in provider.requests)


def test_a_provider_401_reaches_the_client_as_sdu_session_expired(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.data_status = 401

    response = client.get("/api/v1/courses")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"


def test_an_expired_platform_token_with_no_portal_session_is_sdu_session_expired(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True, expires_in=timedelta(seconds=-1))

    response = client.get("/api/v1/courses")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"
    assert provider.requests == []


def test_a_section_with_the_portal_schedule_format_maps_to_fifty_minute_slots():
    from datetime import time

    from app.repositories.sdu_platform.repository import map_section

    section = map_section(
        {"code": "ZZZ 101", "section": "01", "type": "N", "schedule": "1.19:30,1.20:30"}
    )

    assert [(s.weekday, s.start, s.end) for s in section.slots] == [
        (Weekday.MONDAY, time(19, 30), time(20, 20)),
        (Weekday.MONDAY, time(20, 30), time(21, 20)),
    ]
