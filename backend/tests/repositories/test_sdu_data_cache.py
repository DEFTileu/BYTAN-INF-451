from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest

from app.core.errors import DataUnavailableError, NotFoundError, SduSessionExpiredError
from app.repositories.sdu_platform.cache import SessionDataCache
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.repository import SduPlatformRepository
from tests.fake_sdu_platform import FAKE_BASE_URL, section_node
from tests.repositories.test_sdu_platform_repository import _provider


def test_cache_expires_at_three_hours_and_does_not_share_mutable_data():
    now = [0.0]
    cache = SessionDataCache(clock=lambda: now[0])
    calls = []

    def load():
        calls.append(1)
        return {"seats": [20]}

    result = cache.read("session-a", "sections", 10800, load)
    result["seats"].clear()
    now[0] = 10799
    assert cache.read("session-a", "sections", 10800, load) == {"seats": [20]}
    assert len(calls) == 1
    now[0] = 10800
    cache.read("session-a", "sections", 10800, load)
    assert len(calls) == 2


def test_cache_is_bounded_and_never_caches_failures():
    cache = SessionDataCache(max_entries=1)
    cache.read("a", "course", 10800, lambda: 1)
    cache.read("b", "course", 10800, lambda: 2)
    assert cache.read("a", "course", 10800, lambda: 3) == 3
    with pytest.raises(RuntimeError):
        cache.read("a", "failed", 10800, lambda: (_ for _ in ()).throw(RuntimeError()))
    assert cache.read("a", "failed", 10800, lambda: 4) == 4


def test_simultaneous_cache_misses_make_one_upstream_request():
    cache = SessionDataCache()
    calls = []

    def read(_):
        return cache.read("a", "same-course", 10800, lambda: calls.append(1) or 20)

    with ThreadPoolExecutor(max_workers=8) as workers:
        assert list(workers.map(read, range(16))) == [20] * 16
    assert calls == [1]


def test_section_snapshots_reused_between_requests_are_isolated_by_token():
    provider = _provider()
    cache = SessionDataCache()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    first = SduPlatformRepository(http, provider.token, cache_ttl=10800, cache=cache)
    sections, timestamp = first.section_snapshot("INF271")
    assert sections[0].free_seats == 20
    count = len(provider.requests)
    second = SduPlatformRepository(http, provider.token, cache_ttl=10800, cache=cache)
    assert second.section_snapshot("INF271") == (sections, timestamp)
    assert [r.url.path for r in provider.requests[count:]] == ["/auth/me"]
    provider.token = "another-synthetic-token"
    other = SduPlatformRepository(http, provider.token, cache_ttl=10800, cache=cache)
    other.section_snapshot("INF271")
    assert len(provider.requests) > count


def test_profile_does_not_load_sections_and_named_course_loads_only_itself():
    provider = _provider()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    repository = SduPlatformRepository(http, provider.token)
    repository.profile_catalog()
    assert not any("sections" in request.url.path for request in provider.requests)
    repository.sections_for_course("INF271")
    assert [r.url.path for r in provider.requests if "sections" in r.url.path] == [
        "/api/courses/sections/INF 271"
    ]


def test_a_revoked_oauth_token_cannot_read_a_warm_cache():
    provider = _provider()
    cache = SessionDataCache()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    SduPlatformRepository(http, provider.token, cache_ttl=10800, cache=cache).catalog()
    provider.me_status = 401
    with pytest.raises(SduSessionExpiredError):
        SduPlatformRepository(http, provider.token, cache_ttl=10800, cache=cache).catalog()


def test_identical_sections_and_shared_labs_are_deduplicated_in_snapshot():
    provider = _provider()
    lab = section_node("INF 271", "1", "L")
    lecture = section_node("INF 271", "1", "N", labs=[lab])
    provider.sections_body["INF 271"] = {
        "courses": [
            lecture,
            lecture,
            section_node("INF 271", "2", "N", labs=[lab]),
        ]
    }
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    rows, _ = SduPlatformRepository(http, provider.token).section_snapshot("INF271")
    assert sorted(row.id for row in rows) == ["INF271-1L", "INF271-1N", "INF271-2N"]


def test_conflicting_section_quotas_fail_before_entering_cache():
    provider = _provider()
    provider.sections_body["INF 271"] = {
        "courses": [
            section_node("INF 271", "1", "N", quota=30),
            section_node("INF 271", "1", "N", quota=99),
        ]
    }
    cache = SessionDataCache()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    with pytest.raises(DataUnavailableError):
        SduPlatformRepository(http, provider.token, cache_ttl=10800, cache=cache).section_snapshot(
            "INF271"
        )
    provider.sections_body["INF 271"]["courses"].pop()
    rows, _ = SduPlatformRepository(
        http, provider.token, cache_ttl=10800, cache=cache
    ).section_snapshot("INF271")
    assert len(rows) == 1
    assert rows[0].capacity == 30


def _seat_repository(provider, cache, *, study_ttl=10800, seat_ttl=10800):
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())
    return SduPlatformRepository(
        http, provider.token, cache_ttl=study_ttl, seat_cache_ttl=seat_ttl, cache=cache
    )


def _fill_upstream_section(provider):
    for node in provider.sections_body["INF 271"]["courses"]:
        node["stud_count"] = node["quota"]
        node["studCount"] = node["quota"]


def test_a_shorter_seat_lifetime_refetches_sections_but_keeps_the_study_data():
    now = [0.0]
    provider = _provider()
    cache = SessionDataCache(clock=lambda: now[0])
    repository = _seat_repository(provider, cache, seat_ttl=60)
    sections, _ = repository.section_snapshot("INF271")
    assert sections[0].free_seats == 20
    _fill_upstream_section(provider)
    now[0] = 59
    assert _seat_repository(provider, cache, seat_ttl=60).section_snapshot("INF271")[0] == sections
    now[0] = 61
    again = _seat_repository(provider, cache, seat_ttl=60)
    assert again.section_snapshot("INF271")[0][0].free_seats == 0
    paths = [r.url.path for r in provider.requests]
    assert paths.count("/api/student-courses") == 1
    assert sum(path.startswith("/api/courses/sections") for path in paths) == 2


def test_refresh_replaces_a_cached_section_snapshot_for_later_readers():
    now = [0.0]
    provider = _provider()
    cache = SessionDataCache(clock=lambda: now[0])
    repository = _seat_repository(provider, cache)
    _, first_at = repository.section_snapshot("INF271")
    _fill_upstream_section(provider)
    now[0] = 10799
    stale, stale_at = _seat_repository(provider, cache).section_snapshot("INF271")
    assert (stale[0].free_seats, stale_at) == (20, first_at)

    refreshed, refreshed_at = repository.section_snapshot("INF271", refresh=True)
    assert refreshed[0].free_seats == 0
    assert refreshed_at >= first_at
    later = _seat_repository(provider, cache)
    assert later.section_snapshot("INF271") == (refreshed, refreshed_at)
    assert later.section_fetched_at() == {"INF271": refreshed_at}


def test_refresh_still_needs_a_valid_token_and_an_owned_course():
    provider = _provider()
    cache = SessionDataCache()
    repository = _seat_repository(provider, cache)
    repository.section_snapshot("INF271")
    with pytest.raises(NotFoundError):
        repository.section_snapshot("XXX999", refresh=True)
    provider.me_status = 401
    with pytest.raises(SduSessionExpiredError):
        _seat_repository(provider, cache).section_snapshot("INF271", refresh=True)


def test_refresh_inside_the_minimum_interval_returns_the_snapshot_without_an_upstream_call():
    clock = [datetime(2026, 10, 7, 12, 0, tzinfo=timezone.utc)]
    provider = _provider()
    cache = SessionDataCache()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())

    def repository():
        return SduPlatformRepository(
            http,
            provider.token,
            cache_ttl=10800,
            seat_refresh_min_interval=60,
            now=lambda: clock[0],
            cache=cache,
        )

    _, first_at = repository().section_snapshot("INF271")
    _fill_upstream_section(provider)
    calls = len(provider.requests)

    clock[0] += timedelta(seconds=59)
    again, again_at = repository().section_snapshot("INF271", refresh=True)
    assert (again[0].free_seats, again_at) == (20, first_at)
    section_calls = [r for r in provider.requests[calls:] if "sections" in r.url.path]
    assert section_calls == []

    clock[0] += timedelta(seconds=1)
    refreshed, refreshed_at = repository().section_snapshot("INF271", refresh=True)
    assert refreshed[0].free_seats == 0
    assert refreshed_at == clock[0]
    assert len([r for r in provider.requests[calls:] if "sections" in r.url.path]) == 1


def test_the_interval_guard_still_validates_the_token():
    provider = _provider()
    cache = SessionDataCache()
    http = SduPlatformHttp(FAKE_BASE_URL, provider.transport())

    def repository():
        return SduPlatformRepository(
            http, provider.token, cache_ttl=10800, seat_refresh_min_interval=3600, cache=cache
        )

    repository().section_snapshot("INF271")
    provider.me_status = 401
    with pytest.raises(SduSessionExpiredError):
        repository().section_snapshot("INF271", refresh=True)
