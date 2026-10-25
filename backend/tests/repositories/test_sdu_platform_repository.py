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
from app.models.sdu_platform import SduPlatformTokenModel
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.repository import (
    SduPlatformRepository,
    map_sections,
)
from tests.fake_sdu_platform import (
    FAKE_BASE_URL,
    FAKE_CLIENT_ID,
    FakePlatform,
    course_row,
    section_node,
)
from tests.repositories.test_sdu_platform_transcript import sample_transcript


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
    assert not student.credit_limit_known
    assert not catalog.prerequisites_known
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


def test_profile_catalog_skips_sections_until_the_full_catalog_is_needed():
    provider = _provider()
    repository = _repository(provider)

    student = repository.default_student()
    profile_catalog = repository.profile_catalog()

    assert student.program == "Information Systems"
    assert profile_catalog.courses["CSS105"].credits == 3
    assert profile_catalog.sections == {}
    assert [r.url.path for r in provider.requests] == [
        "/api/student-courses",
        "/api/sdu/profile",
    ]

    catalog = repository.catalog()

    assert "INF271-1N" in catalog.sections
    assert [r.url.path for r in provider.requests] == [
        "/api/student-courses",
        "/api/sdu/profile",
        "/api/courses/sections/INF 271",
    ]


def test_the_bearer_token_is_sent_to_both_data_routes():
    provider = _provider()
    _repository(provider).catalog()

    assert {r.headers["authorization"] for r in provider.requests} == {f"Bearer {provider.token}"}
    assert {r.url.path for r in provider.requests} == {
        "/api/student-courses",
        "/api/sdu/profile",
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
        sdu_seat_refresh_min_interval_seconds=0,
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

    def sign_in(with_token: bool, expires_in: timedelta = timedelta(days=1)):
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
            session.commit()
        client.cookies.set(SESSION_COOKIE_NAME, create_session_token(account_id))

    yield provider, sign_in
    for dep in (get_sdu_settings, get_data_source_ceiling, get_sdu_platform_http):
        fastapi_app.dependency_overrides.pop(dep, None)


def test_an_sdu_account_with_a_platform_token_reads_through_the_platform(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)

    response = client.get("/api/v1/courses")

    assert response.status_code == 200
    assert {c["code"] for c in response.json()["items"]} == {"CSS105", "INF271"}
    assert any(r.url.path == "/api/student-courses" for r in provider.requests)


def test_live_transcript_is_read_once_without_loading_the_profile(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.transcript_body = sample_transcript()

    response = client.get("/api/v1/profile/transcript")

    assert response.status_code == 200
    body = response.json()
    assert body["cumulative_gpa"] is None
    assert body["total_credits"] is None
    assert body["passed_credits"] is None
    assert [semester["number"] for semester in body["semesters"]] == [1, 2]
    assert body["semesters"][0]["total_credits"] is None
    assert body["semesters"][0]["courses"][1]["grade_percent"] == 91
    assert body["semesters"][0]["courses"][0]["credits"] is None
    assert "private" not in response.text
    assert [request.url.path for request in provider.requests] == [
        "/api/integrations/v1/transcript"
    ]


@pytest.mark.parametrize("provider_status", [401, 403])
def test_live_transcript_reports_a_rejected_sdu_token(client, wired, provider_status):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.data_status = provider_status

    response = client.get("/api/v1/profile/transcript")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"


def test_a_provider_401_reaches_the_client_as_sdu_session_expired(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.data_status = 401

    response = client.get("/api/v1/courses")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "sdu_session_expired"


def test_an_expired_platform_token_is_sdu_session_expired(client, wired):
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


def test_the_program_comes_from_the_portal_profile():
    provider = _provider()
    provider.profile_body = {"program": "  Information   Systems ", "status": "Active"}

    assert _repository(provider).default_student().program == "Information Systems"


@pytest.mark.parametrize("status", [401, 403, 404, 502])
def test_a_failing_portal_profile_keeps_the_transcript_with_no_program(status):
    provider = _provider()
    provider.profile_status = status

    student = _repository(provider).default_student()

    assert student.program is None
    assert [c.code for c in student.completed] == ["CSS105"]


@pytest.mark.parametrize("body", [{}, {"program": None}, {"program": "  "}, {"program": 7}, []])
def test_a_profile_without_a_usable_program_is_unknown(body):
    provider = _provider()
    provider.profile_body = body

    assert _repository(provider).default_student().program is None


def test_the_identity_is_read_from_auth_me():
    provider = _provider()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    provider.fullname = "  Fake   Student Name "

    identity = http.identity(provider.token)

    assert identity.student_id == provider.student_id
    assert identity.fullname == "Fake Student Name"


@pytest.mark.parametrize("fullname", [None, "", "   ", 5])
def test_a_missing_or_blank_fullname_is_none(fullname):
    provider = _provider()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    provider.fullname = fullname

    assert http.identity(provider.token).fullname is None


def test_a_very_long_fullname_is_capped_to_the_column():
    provider = _provider()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    provider.fullname = "X" * 300

    assert len(http.identity(provider.token).fullname) == 80


def test_an_sdu_profile_is_read_only_and_comes_from_the_platform(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.profile_body = {"program": "Information Systems", "status": "Active"}

    response = client.get("/api/v1/profile")

    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "sdu_platform"
    assert body["editable"] is False
    assert body["program"] == "Information Systems"
    assert [c["code"] for c in body["completed"]] == ["CSS105"]
    assert body["completed"][0]["credits"] == 3
    assert body["earned_credits"] == 3
    assert [r.url.path for r in provider.requests] == [
        "/api/student-courses",
        "/api/sdu/profile",
    ]


def test_an_sdu_accounts_studies_are_read_from_the_platform_and_read_only(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)

    response = client.get("/api/v1/account/studies")

    assert response.status_code == 200
    assert response.json() == {
        "program": "Information Systems",
        "year": 1,
        "credit_limit": None,
        "credit_limit_known": False,
        "source": "sdu_platform",
        "editable": False,
    }
    assert [request.url.path for request in provider.requests] == [
        "/api/student-courses",
        "/api/sdu/profile",
    ]


def test_the_account_of_an_sdu_student_says_its_profile_is_read_only(client, wired):
    _, sign_in = wired
    sign_in(with_token=True)

    body = client.get("/api/v1/auth/me").json()

    assert body["profile_source"] == "sdu_platform"
    assert body["profile_editable"] is False


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("/api/v1/account/name", {"first_name": "A", "last_name": "B"}),
        ("/api/v1/account/studies", {"program": "Computer Science", "year": 2}),
    ],
)
def test_writing_name_or_studies_on_an_sdu_account_is_a_409(client, wired, path, payload):
    _, sign_in = wired
    sign_in(with_token=True)

    response = client.put(path, json=payload)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "sdu_profile_read_only"


def test_the_sdu_profile_with_the_provider_down_is_data_unavailable(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.down = True

    for path in ("/api/v1/profile", "/api/v1/account/studies"):
        response = client.get(path)
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "data_unavailable"


def test_an_sdu_profile_with_a_dead_token_is_sdu_session_expired(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.data_status = 401

    for path in ("/api/v1/profile", "/api/v1/account/studies"):
        response = client.get(path)
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "sdu_session_expired"


def test_a_stored_student_on_an_sdu_account_never_shadows_the_platform(
    client, wired, test_db_engine
):
    from app.models.student import StudentModel

    _, sign_in = wired
    sign_in(with_token=True)
    account_id = client.get("/api/v1/auth/me").json()["id"]
    factory = sessionmaker(bind=test_db_engine, autoflush=False, future=True)
    with factory() as session:
        session.add(StudentModel(id="student-aaaaaaaaaaaaaaaa", program="Stored Program", year=4))
        session.flush()
        session.get(AccountModel, account_id).student_id = "student-aaaaaaaaaaaaaaaa"
        session.commit()

    body = client.get("/api/v1/profile").json()
    named = client.get("/api/v1/profile", params={"student_id": "student-aaaaaaaaaaaaaaaa"})
    studies = client.get("/api/v1/account/studies").json()

    assert body["source"] == "sdu_platform"
    assert body["program"] == "Information Systems"
    assert named.status_code == 404
    assert studies["program"] == "Information Systems"
    assert studies["editable"] is False


def test_a_missing_portal_program_is_null_not_a_placeholder(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)
    provider.profile_status = 502

    assert client.get("/api/v1/profile").json()["program"] is None
    assert client.get("/api/v1/account/studies").json()["program"] is None


def test_no_credit_transcript_row_keeps_its_prerequisite_evidence():
    provider = _provider()
    provider.courses_body["courses"].append(
        course_row("INF 100", credits=None, grade="B", passed=True, sections_action=None)
    )

    repository = _repository(provider)

    assert "INF100" in repository.default_student().passed_codes
    assert "INF100" not in repository.catalog().courses


def test_live_course_detail_and_sections_fetch_only_that_course(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)

    detail = client.get("/api/v1/courses/INF271")
    sections = client.get("/api/v1/courses/INF271/sections")

    assert detail.status_code == 200 and sections.status_code == 200
    assert len(sections.json()) == len(detail.json()["sections"])
    fetched = {r.url.path for r in provider.requests if "/sections/" in r.url.path}
    assert fetched == {"/api/courses/sections/INF 271"}


def test_live_course_details_show_unknown_prerequisites(client, wired):
    _, sign_in = wired
    sign_in(with_token=True)

    body = client.get("/api/v1/courses/INF271").json()

    assert body["prerequisites_known"] is False
    assert body["requires"] is None
    assert body["corequires"] is None


def test_live_catalog_sections_carry_the_seat_snapshot_time_and_can_be_refreshed(client, wired):
    provider, sign_in = wired
    sign_in(with_token=True)

    listed = client.get("/api/v1/courses/INF271/sections").json()
    assert all(section["seats_fetched_at"] for section in listed)
    assert client.get("/api/v1/courses").json()["items"][1]["sections"][0]["seats_fetched_at"]

    for node in provider.sections_body["INF 271"]["courses"]:
        node["stud_count"] = node["quota"]
    refreshed = client.post("/api/v1/courses/INF271/sections/refresh")

    assert refreshed.status_code == 200
    body = refreshed.json()
    assert {s["free_seats"] for s in body["sections"] if s["kind"] == "N"} == {0}
    assert body["fetched_at"] >= listed[0]["seats_fetched_at"]
    again = client.get("/api/v1/courses/INF271/sections").json()
    assert {s["free_seats"] for s in again if s["kind"] == "N"} == {0}
    assert client.post("/api/v1/courses/XXX999/sections/refresh").status_code == 404


def test_refreshing_sections_without_a_session_token_is_refused(client, wired):
    _, sign_in = wired
    sign_in(with_token=False)

    assert client.post("/api/v1/courses/INF271/sections/refresh").status_code in {401, 403}
