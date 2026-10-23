"""Live catalog reads fetch sections only for the courses a request needs (audit A03)."""

from __future__ import annotations

import httpx
import pytest

from app.core.errors import DataUnavailableError, SduPlatformFailedError
from app.domain.models import Weekday
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.repository import SduPlatformRepository
from app.services.catalog import CatalogService
from tests.fake_sdu_platform import FAKE_BASE_URL, FakePlatform, course_row, section_node

CODES = ["INF 101", "INF 102", "INF 103", "INF 104", "INF 105"]


def _provider() -> FakePlatform:
    provider = FakePlatform()
    provider.courses_body = {"courses": [course_row(c, semester=3) for c in CODES]}
    for code in CODES:
        provider.sections_body[code] = {
            "courses": [section_node(code, "1", "N", schedule="Пн 09:00–09:50")]
        }
    provider.sections_body["INF 103"] = {
        "courses": [section_node("INF 103", "1", "N", schedule="Пт 09:00–09:50")]
    }
    provider.sections_body["INF 105"] = {"courses": "malformed"}
    return provider


def _service(provider: FakePlatform) -> CatalogService:
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    return CatalogService(SduPlatformRepository(http, provider.token))


def _section_requests(provider: FakePlatform) -> list[str]:
    prefix = "/api/courses/sections/"
    return [
        r.url.raw_path.decode()[len(prefix) :]
        for r in provider.requests
        if r.url.path.startswith(prefix)
    ]


def test_a_page_of_one_fetches_sections_for_that_course_only():
    provider = _provider()
    service = _service(provider)

    courses, total = service.list_courses(limit=1)
    sections = service.sections_by_course(c.code for c in courses)

    assert total == 5
    assert [c.code for c in courses] == ["INF101"]
    assert len(sections["INF101"]) == 1
    assert len(_section_requests(provider)) == 1
    assert len(provider.requests) == 3  # student-courses, profile, one sections request


def test_an_unrelated_malformed_course_does_not_break_a_filtered_page():
    provider = _provider()
    service = _service(provider)

    courses, total = service.list_courses(search="INF101")
    sections = service.sections_by_course(c.code for c in courses)

    assert total == 1
    assert sections["INF101"]
    assert len(_section_requests(provider)) == 1


def test_course_detail_and_sections_fetch_only_the_requested_course():
    provider = _provider()
    service = _service(provider)

    service.get_course("INF102")
    assert service.catalog_for(["INF102"]).prerequisites_known is False
    sections = service.sections_for("INF102")

    assert len(sections) == 1
    assert len(_section_requests(provider)) == 1


def test_asking_for_the_malformed_course_itself_still_fails():
    service = _service(_provider())

    with pytest.raises(DataUnavailableError):
        service.sections_for("INF105")


def test_a_weekday_filter_keeps_correct_totals_and_loads_each_candidate_once():
    provider = _provider()
    service = _service(provider)

    courses, total = service.list_courses(weekday=Weekday.FRIDAY, search="INF103", limit=1)
    sections = service.sections_by_course(c.code for c in courses)

    assert [c.code for c in courses] == ["INF103"]
    assert total == 1
    assert len(sections["INF103"]) == 1
    assert len(_section_requests(provider)) == 1


def test_a_weekday_filter_counts_across_pages():
    provider = _provider()
    provider.sections_body["INF 105"] = {"courses": []}
    service = _service(provider)

    courses, total = service.list_courses(weekday=Weekday.MONDAY, limit=2)

    assert total == 3  # INF101, INF102 and INF104; INF103 is Friday, INF105 has no sections
    assert [c.code for c in courses] == ["INF101", "INF102"]


def test_the_http_client_is_reused_across_requests_and_closed_safely():
    provider = _provider()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())

    http.get_json("/api/student-courses", provider.token)
    first = http._shared
    http.get_json("/api/sdu/profile", provider.token)

    assert first is not None and http._shared is first
    http.close()
    http.close()
    assert first.is_closed
    http.get_json("/api/student-courses", provider.token)  # lazily reopened after close
    assert http._shared is not first
    http.close()


def test_an_upstream_cookie_is_never_replayed_on_the_shared_client():
    seen = []

    def handler(request):
        seen.append(request.headers.get("cookie"))
        return httpx.Response(200, json={}, headers={"set-cookie": "sid=abc; Path=/"})

    http = SduPlatformHttp(FAKE_BASE_URL, httpx.MockTransport(handler))
    http.get_json("/api/a", "t")
    http.get_json("/api/b", "t")

    assert seen == [None, None]
    http.close()


def test_closing_during_a_request_is_a_typed_failure_not_a_500():
    def handler(request):
        raise RuntimeError("Cannot send a request, as the client has been closed.")

    http = SduPlatformHttp(FAKE_BASE_URL, httpx.MockTransport(handler))

    with pytest.raises(DataUnavailableError):
        http.get_json("/api/a", "t")
    with pytest.raises(SduPlatformFailedError):
        http.identity("t")
    http.close()
