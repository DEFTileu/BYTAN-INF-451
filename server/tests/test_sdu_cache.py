import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from bytan import sdu_live
from bytan.main import create_app
from bytan.sdu_live import SwrCache, _Rejected, _Unavailable
from tests.sdu_fake import sdu, sign_in, _fresh_cache  # noqa: F401  (fixtures)
from tests.test_data_source import _get, _probe

SECTIONS_PATH = "/api/courses/sections/INF 351"


class Executor:
    """Stands in for the background pool: tasks run on `run()` (or at once with auto=True)."""

    def __init__(self, auto=False):
        self.auto, self.tasks = auto, []

    def submit(self, fn, *args):
        if self.auto:
            fn(*args)
        else:
            self.tasks.append((fn, args))

    def run(self):
        tasks, self.tasks = self.tasks, []
        for fn, args in tasks:
            fn(*args)


class Source:
    def __init__(self):
        self.calls, self.fail = 0, None

    def __call__(self):
        self.calls += 1
        if self.fail:
            raise self.fail
        return {"n": self.calls}


@pytest.fixture
def clock():
    return [0.0]


def make(clock, executor=None, **kw):
    return SwrCache("t", kw.pop("max_entries", 8), clock=lambda: clock[0], executor=executor or Executor(), **kw)


# ---------- through load(): what is shared and what is not ----------

def _second_student():
    return TestClient(create_app())


def test_two_students_share_one_sections_fetch_but_not_personal_data(client, sdu):
    other = _second_student()
    sign_in(client, sdu)
    sign_in(other, sdu)
    sdu.calls.clear()
    assert _get(client, _probe()).status_code == 200
    assert _get(other, _probe()).status_code == 200
    assert sdu.calls.count(SECTIONS_PATH) == 1
    assert sdu.calls.count("/api/student-courses") == 2  # personal data is keyed by SDU session
    assert sdu.calls.count("/api/sdu/profile") == 2


def test_cached_sections_hold_only_shared_fields(client, sdu):
    sign_in(client, sdu)
    _get(client, _probe())
    cached = sdu_live.sections_cache._entries["INF351"][1]
    shared = {"id", "course_code", "kind", "number", "instructor", "capacity", "enrolled", "seats_left", "slots",
              "children", "fetched_at", "forced"}
    assert cached and all(set(s.model_dump()) == shared for s in cached)


def test_sections_go_stale_and_refresh_in_the_background_while_students_keep_their_data(client, sdu, monkeypatch):
    clock, executor = [0.0], Executor()
    monkeypatch.setattr(sdu_live.sections_cache, "_clock", lambda: clock[0])
    monkeypatch.setattr(sdu_live.sections_cache, "_executor", executor)
    sign_in(client, sdu)
    sdu.calls.clear()
    _get(client, _probe())
    clock[0] = 121  # past SDU_SECTIONS_FRESH_SECONDS, inside the stale window
    assert _get(client, _probe()).status_code == 200
    assert sdu.calls.count(SECTIONS_PATH) == 1 and len(executor.tasks) == 2  # one per plan course, none run yet
    executor.run()
    assert sdu.calls.count(SECTIONS_PATH) == 2


# ---------- the cache itself ----------

def test_stale_returns_immediately_and_refreshes_once(clock):
    executor, source = Executor(), Source()
    cache = make(clock, executor)
    assert cache.get("k", 10, 100, source) == {"n": 1}
    clock[0] = 11
    assert cache.get("k", 10, 100, source) == {"n": 1} == cache.get("k", 10, 100, source)
    assert source.calls == 1 and len(executor.tasks) == 1  # two stale reads, one refresh queued
    executor.run()
    assert source.calls == 2
    assert cache.get("k", 10, 100, source) == {"n": 2}  # refreshed and fresh again
    assert source.calls == 2


def test_failed_refresh_keeps_stale_and_allows_another_try(clock, caplog):
    executor, source = Executor(auto=True), Source()
    cache = make(clock, executor, log_keys=True)
    cache.get("INF351", 10, 100, source)
    clock[0] = 11
    source.fail = _Unavailable("boom with-a-token")
    assert cache.get("INF351", 10, 100, source) == {"n": 1}
    assert cache.get("INF351", 10, 100, source) == {"n": 1}
    assert source.calls == 3  # the failed refresh released its slot, so the next stale read retried
    assert "INF351" in caplog.text and "_Unavailable" in caplog.text
    assert "with-a-token" not in caplog.text


def test_rejected_refresh_ends_nothing_and_only_personal_data_is_dropped(clock):
    for drop, expect_stale in ((False, True), (True, False)):
        source = Source()
        cache = make(clock, Executor(auto=True), drop_on_reject=drop)
        clock[0] = 0
        cache.get("k", 10, 100, source)
        clock[0] = 11
        source.fail = _Rejected()
        assert cache.get("k", 10, 100, source) == {"n": 1}  # never raises from the background
        assert ("k" in cache._entries) is expect_stale


def test_beyond_the_stale_window_loads_synchronously(clock):
    executor, source = Executor(), Source()
    cache = make(clock, executor)
    cache.get("k", 10, 100, source)
    clock[0] = 111  # fresh + stale
    assert cache.get("k", 10, 100, source) == {"n": 2}
    assert source.calls == 2 and executor.tasks == []


def test_a_sync_load_error_propagates_and_is_not_cached(clock):
    source = Source()
    cache = make(clock)
    source.fail = _Unavailable("down")
    with pytest.raises(_Unavailable):
        cache.get("k", 10, 100, source)
    source.fail = None
    assert cache.get("k", 10, 100, source) == {"n": 2}


def test_lru_evicts_the_oldest_and_a_drop_beats_a_running_load(clock):
    cache = make(clock, max_entries=2)
    for key in "abc":
        cache.get(key, 10, 0, Source())
    assert list(cache._entries) == ["b", "c"]
    cache.get("b", 10, 0, Source())  # touching b makes c the oldest
    cache.get("d", 10, 0, Source())
    assert list(cache._entries) == ["b", "d"]

    def drop_midway():
        cache.drop("x")
        return 1

    cache.get("x", 10, 0, drop_midway)
    assert "x" not in cache._entries  # the dropped session is not resurrected by its own in-flight load


def test_concurrent_misses_on_one_key_do_one_fetch(clock):
    cache, release, calls = make(clock), threading.Event(), []

    def slow():
        calls.append(1)
        assert release.wait(5)
        return {"n": 1}

    with ThreadPoolExecutor(8) as pool:
        futures = [pool.submit(cache.get, "k", 10, 100, slow) for _ in range(8)]
        while not calls:
            pass
        release.set()
        assert [f.result(5) for f in futures] == [{"n": 1}] * 8
    assert len(calls) == 1


def test_a_waiter_whose_leader_was_rejected_loads_with_its_own_token(clock):
    cache, started, release = make(clock), threading.Event(), threading.Event()
    results = []

    def dead():
        started.set()
        assert release.wait(5)
        raise _Rejected

    def leader():
        with pytest.raises(_Rejected):
            cache.get("k", 10, 100, dead)

    t = threading.Thread(target=leader)
    t.start()
    assert started.wait(5)
    waiter = threading.Thread(target=lambda: results.append(cache.get("k", 10, 100, lambda: {"n": "mine"})))
    waiter.start()
    time.sleep(0.2)  # let the waiter queue behind the leader's flight
    release.set()
    t.join(5)
    waiter.join(5)
    assert results == [{"n": "mine"}]


def test_different_keys_load_in_parallel(clock):
    cache, slow_started, release = make(clock), threading.Event(), threading.Event()

    def slow():
        slow_started.set()
        assert release.wait(5)
        return "slow"

    with ThreadPoolExecutor(2) as pool:
        slow_future = pool.submit(cache.get, "a", 10, 100, slow)
        assert slow_started.wait(5)
        assert cache.get("b", 10, 100, lambda: "fast") == "fast"  # would hang if "a" held a shared lock
        assert not slow_future.done()
        release.set()
        assert slow_future.result(5) == "slow"


def test_profile_does_not_wait_for_sections(client, sdu):
    sign_in(client, sdu)
    sdu.sections_down = {"INF 351", "CSC 201"}
    sdu.calls.clear()
    assert client.get("/api/me/profile").status_code == 200
    assert not any(c.startswith("/api/courses/sections/") for c in sdu.calls)


def test_one_course_down_leaves_the_others(client, sdu):
    sign_in(client, sdu)
    sdu.sections_down = {"INF 351"}
    courses = {c["code"]: c for c in client.get("/api/courses").json()}
    assert courses["INF351"]["sections"] == []
    assert courses["CSC201"]["sections"]


def test_profile_transcript_has_semesters_electives_and_gpa(client, sdu):
    sign_in(client, sdu)
    body = client.get("/api/me/profile").json()
    rows = {r["code"]: r for r in body["transcript"]}
    assert [r["semester"] for r in body["transcript"]] == sorted(r["semester"] for r in body["transcript"])
    assert rows["MAT161"]["semester"] == 1 and rows["MAT161"]["grade_point"] == 3.0
    assert rows["HUM105"]["grade"] == "A-" and rows["HUM105"]["ects"] == 5  # the taken elective, not "HUM 1XX"
    assert rows["INF281"]["in_progress"] is True and rows["INF281"]["grade_point"] is None
    assert body["credits_earned"] == 5 + 3  # MAT161 + HUM105; INF271 failed, INF281 in progress
    assert body["gpa"] == round((3.0 * 5 + 0.0 * 5 + 3.67 * 3) / 13, 2)
    assert body["semesters"][:2] == [{"semester": 1, "credits_earned": 5, "gpa": 3.0},
                                     {"semester": 2, "credits_earned": 3, "gpa": round((0.0 * 5 + 3.67 * 3) / 8, 2)}]


def test_courses_carry_semester_year_ects_and_sdu_prerequisites(client, sdu):
    sign_in(client, sdu)
    courses = {c["code"]: c for c in client.get("/api/courses").json()}
    csc = courses["CSC201"]
    assert (csc["semester"], csc["year"], csc["ects"]) == (4, 2, 8)
    assert csc["requires"] == ["MAT161"] and csc["prerequisites_known"] is True
    assert csc["requisites_text"] == "Calculus"
