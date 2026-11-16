"""sdu_live.load_curriculum: the study plan the semester planner reads (spec 4.1, 5.1)."""

import logging
from urllib.parse import quote

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import select

from bytan import sdu_live
from bytan.db import Account, AuthSession, SduSession, SessionLocal
from bytan.sdu_live import (_Forbidden, _check_allowed, map_curriculum_row, map_elective_options, map_sections,
                            slot_entries)
from bytan.security import AuthContext
from tests.sdu_fake import TOKEN, sdu, sign_in, _fresh_cache  # noqa: F401  (fixtures)

PROG = {"prog_code": "10103", "prog_year": 2025, "prog_track": "TRACK0"}


def _sections_action(code, **extra):
    return {"endpoint": f"/api/courses/sections/{quote(code)}",
            "params": {"course_code": code, **PROG, "muf_sq_id": None, **extra}}


def _elective_action(code, group_title, **extra):
    return {"endpoint": f"/api/courses/electives/{quote(code)}",
            "params": {"elective_code": code, "muf_sq_id": "77", "sent_from": "ProgramByCode",
                       "group_title": group_title, **PROG, "period_no": 1, **extra}}


def _row(code, name, semester, grade=None, **extra):
    return {"course_code": code, "course_name": name, "credits": 5, "course_type": "mandatory",
            "semester": semester, "grade": grade, "passed": grade not in (None, "IP", "F"), **extra}


ROWS = [
    _row("MAT 161", "Calculus", 1, "B", ects=8),
    _row("INF 271", "PMIS", 2, "F"),
    _row("HUM 1XX", "Humanities", 2, "A-", course_type="elective", selected_course_code="HUM 105"),
    _row("INF 281", "Running now", 3, "IP"),
    _row("INF 351", "Databases", 4, ects=7, requisites="Calculus", sections_action=_sections_action("INF 351")),
    _row("CSC 201", "Algorithms", 4, course_type="elective", sections_action=_sections_action("CSC 201")),
    _row("INF 3XX", "Technical elective", 4, course_type="elective", elective_group="Tech",
         elective_action=_elective_action("INF 3XX", "Technical electives")),
    _row("HUM 2XX", "Humanities elective", 4, course_type="elective", elective_group="Humanities",
         selected_course_code="HUM 210", elective_action=_elective_action("HUM 2XX", None, muf_sq_id="78")),
    _row("INF 3XX", "Technical elective", 6, course_type="elective", elective_group="Tech"),
]


def _node(code, section, kind, quota=30, count=10, schedule="-", labs=(), **extra):
    return {"id": f"{code}{section}{kind}", "code": code, "section": section, "type": kind, "teacher": None,
            "quota": quota, "stud_count": count, "schedule": schedule, "labs": list(labs), **extra}


def _linked_sections():
    p1 = _node("INF 351", "01", "P", schedule="3.13:30")
    return {"courses": [
        _node("INF 351", "01", "N", schedule="2.10:30", labs=[p1, _node("INF 351", "01", "L", schedule="4.09:30")],
              message="Registered as Aigerim"),
        _node("INF 351", "02", "N", schedule="2.12:30", labs=[dict(p1), _node("INF 351", "02", "P", schedule="5.09:30")]),
    ]}


OPTIONS = [
    {"code": "INF 361", "name": "Machine Learning", "credits": "5", "ects": "8", "language": "English",
     "available": True, "action": _sections_action("INF 361", muf_sq_id="77")},
    {"code": "INF 362", "name": "Security", "credits": "3", "ects": "5", "language": "Russian",
     "available": False, "action": None},
]


@pytest.fixture
def ctx(client, sdu):
    sign_in(client, sdu)
    sdu.rows = ROWS
    sdu.sections = {"INF 351": _linked_sections(), "CSC 201": {"courses": [_node("CSC 201", "01", "N")]},
                    "INF 361": {"courses": [_node("INF 361", "01", "N", schedule="1.09:30")]}}
    sdu.electives = {"INF 3XX": OPTIONS, "HUM 2XX": OPTIONS}
    sdu.calls.clear()
    sdu.requests.clear()
    with SessionLocal() as db:
        yield db, AuthContext(db.scalar(select(Account)), db.scalar(select(AuthSession)))


def load(ctx, **kw):
    return sdu_live.load_curriculum(*ctx, **kw)


def _asked(sdu, prefix):
    return [(path, params) for path, params in sdu.requests if path.startswith(prefix)]


# ---------- rows ----------

def test_every_row_is_kept_slots_included(ctx):
    data = load(ctx)
    assert [(r.code, r.semester, r.is_slot) for r in data.rows] == [
        ("MAT161", 1, False), ("INF271", 2, False), ("HUM1XX", 2, True), ("INF281", 3, False), ("INF351", 4, False),
        ("CSC201", 4, False), ("INF3XX", 4, True), ("HUM2XX", 4, True), ("INF3XX", 6, True)]
    assert data.program == "Information Systems"


def test_taken_slot_keeps_grade_and_selected_code(ctx):
    taken = next(r for r in load(ctx).rows if r.code == "HUM1XX")
    assert (taken.grade, taken.passed, taken.selected_code, taken.choosable) == ("A-", True, "HUM105", False)


def test_selected_code_survives_without_a_grade(ctx):
    cart = next(r for r in load(ctx).rows if r.code == "HUM2XX")
    assert (cart.grade, cart.selected_code, cart.choosable) == (None, "HUM210", True)


def test_in_progress_and_failed_rows(ctx):
    rows = {r.code: r for r in load(ctx).rows}
    assert (rows["INF281"].grade, rows["INF281"].in_progress, rows["INF281"].passed) == ("IP", True, False)
    assert (rows["INF271"].grade, rows["INF271"].in_progress, rows["INF271"].passed) == ("F", False, False)


def test_choosable_means_a_sections_or_an_elective_action(ctx):
    choosable = {r.code + str(r.semester) for r in load(ctx).rows if r.choosable}
    assert choosable == {"INF3514", "CSC2014", "INF3XX4", "HUM2XX4"}


def test_slot_group_comes_from_the_action_then_from_the_row(ctx):
    groups = {(r.code, r.semester): r.slot_group for r in load(ctx).rows if r.is_slot}
    assert groups[("INF3XX", 4)] == "Technical electives"  # the action's group_title wins over elective_group
    assert groups[("HUM2XX", 4)] == "Humanities"  # no group_title: elective_group
    assert groups[("INF3XX", 6)] == "Tech"
    assert groups[("HUM1XX", 2)] is None


def test_numbers_and_requisites_are_plain(ctx):
    row = next(r for r in load(ctx).rows if r.code == "INF351")
    assert (row.credits, row.ects, row.requisites_text, row.kind) == (5, 7, "Calculus", "mandatory")


def test_rows_without_a_code_or_a_semester_are_dropped():
    assert map_curriculum_row({"course_name": "x", "semester": 1}) is None
    assert map_curriculum_row(_row("INF 351", "x", 13)) is None
    assert map_curriculum_row(_row("INF 351", "x", None)) is None


# ---------- elective options ----------

def test_options_are_fetched_with_the_actions_params_and_mapped(ctx, sdu):
    data = load(ctx)
    (path, params), = _asked(sdu, "/api/courses/electives/INF 3XX")
    assert params == {"muf_sq_id": "77", "sent_from": "ProgramByCode", "group_title": "Technical electives",
                      "prog_code": "10103", "prog_year": "2025", "prog_track": "TRACK0", "period_no": "1"}
    ml, sec = data.elective_options[(4, "INF3XX")]
    assert (ml.code, ml.title, ml.credits, ml.ects, ml.language, ml.available) == (
        "INF361", "Machine Learning", 5, 8, "English", True)
    assert (sec.credits, sec.ects, sec.available) == (3, 5, False)


def test_failed_options_are_none_and_slots_without_an_action_too(ctx, sdu):
    sdu.electives["HUM 2XX"] = 502
    options = load(ctx).elective_options
    assert options[(4, "HUM2XX")] is None  # the endpoint answered 502
    assert options[(6, "INF3XX")] is None  # no action on the row: no options
    assert set(options) == {(4, "INF3XX"), (4, "HUM2XX"), (6, "INF3XX")}  # HUM1XX is graded


def test_empty_or_unreadable_options_are_none(ctx, sdu):
    sdu.electives["INF 3XX"] = []
    assert load(ctx).elective_options[(4, "INF3XX")] is None
    sdu_live.clear_caches()
    sdu.electives["INF 3XX"] = {"not": "a list"}
    assert load(ctx).elective_options[(4, "INF3XX")] is None


def test_option_mapping_parses_strings_and_skips_unreadable_codes():
    found = map_elective_options([
        {"code": "inf 361", "name": " Machine  Learning ", "credits": "5", "ects": "7.5", "language": "",
         "available": True, "action": _sections_action("INF 361")},
        {"code": "?", "name": "bad"},
        {"code": "CSC 421", "name": "Closed", "credits": "x", "ects": None, "available": False,
         "action": _sections_action("CSC 421")},
    ])
    first, closed = found
    assert first[0].model_dump() == {"code": "INF361", "title": "Machine Learning", "credits": 5, "ects": 7,
                                     "language": None, "available": True}
    assert first[1].endpoint == "/api/courses/sections/INF%20361"
    assert closed[0].credits == 0 and closed[0].ects is None and closed[1] is None  # a closed option has no action


def test_slot_keys_are_per_semester_and_the_domain_numbers_them():
    def entry(code, semester, grade=None):
        return map_curriculum_row(_row(code, code, semester, grade, course_type="elective"))
    entries = [entry("INF 3XX", 4), entry("INF 3XX", 4), entry("INF 3XX", 6), entry("HUM 1XX", 4, "A"),
               entry("INF 3XX", 6), entry("INF 3XX", 6), entry("HUM 2XX", 6, "IP")]
    keys = slot_entries(entries)
    assert list(keys) == [(4, "INF3XX"), (4, "INF3XX#2"), (6, "INF3XX"), (6, "INF3XX#2"), (6, "INF3XX#3")]
    assert keys[(4, "INF3XX#2")] is entries[1] and keys[(6, "INF3XX")] is entries[2]
    assert keys[(6, "INF3XX#3")] is entries[5]


def test_a_slot_code_in_two_semesters_keeps_both_semesters_options(ctx, sdu):
    rows = [dict(r) for r in ROWS]
    rows[-1]["elective_action"] = _elective_action("INF 3XX", "Technical electives", muf_sq_id="99")
    sdu.rows = rows
    options = load(ctx).elective_options
    assert [o.code for o in options[(4, "INF3XX")]] == ["INF361", "INF362"]
    assert [o.code for o in options[(6, "INF3XX")]] == ["INF361", "INF362"]
    assert options[(4, "INF3XX")] is not options[(6, "INF3XX")]
    assert len(_asked(sdu, "/api/courses/electives/INF 3XX")) == 2  # one request per semester's slot


# ---------- sections ----------

def test_sections_are_requested_as_given_with_their_params(ctx, sdu):
    load(ctx)
    (path, params), = _asked(sdu, "/api/courses/sections/INF 351")
    assert params == {"prog_code": "10103", "prog_year": "2025", "prog_track": "TRACK0"}  # no course_code, no empty muf_sq_id
    (_, option_params), = _asked(sdu, "/api/courses/sections/INF 361")
    assert option_params["muf_sq_id"] == "77"
    assert not _asked(sdu, "/api/courses/sections/INF 362")  # a closed option has no action
    assert not any(path.endswith("3XX") for path, _ in _asked(sdu, "/api/courses/sections/"))


def test_lecture_children_and_a_practice_under_two_lectures(ctx):
    course = load(ctx).courses["INF351"]
    by_id = {s.id: s for s in course.sections}
    assert sorted(by_id) == ["INF351-01L", "INF351-01N", "INF351-01P", "INF351-02N", "INF351-02P"]  # one 01P
    assert by_id["INF351-01N"].children == ["INF351-01P", "INF351-01L"]
    assert by_id["INF351-02N"].children == ["INF351-01P", "INF351-02P"]
    assert by_id["INF351-01P"].children == []
    assert course.links_known is True


def test_links_stay_unknown_when_a_practice_belongs_to_no_lecture():
    response = {"courses": [_node("INF 351", "01", "N"), _node("INF 351", "09", "P")]}
    assert not sdu_live._linked(map_sections(response, link=True))
    assert not sdu_live._linked([])


def test_option_courses_exist_with_their_sections(ctx):
    data = load(ctx)
    ml = data.courses["INF361"]
    assert (ml.title, ml.credits, ml.ects, ml.kind, ml.elective_group, ml.prerequisites_known) == (
        "Machine Learning", 5, 8, "elective", "Technical electives", False)
    assert [s.id for s in ml.sections] == ["INF361-01N"]
    assert data.courses["INF362"].sections == []  # closed: listed, no sections
    assert "HUM105" in data.courses  # the taken slot's course; INF3XX itself is no course
    assert "INF3XX" not in data.courses


def test_sections_carry_fetch_time_and_are_not_forced(ctx):
    sections = load(ctx).courses["INF351"].sections
    assert all(s.fetched_at is not None and s.forced is False for s in sections)


def test_one_course_502_gives_empty_sections_that_are_not_cached(ctx, sdu):
    sdu.sections_down = {"INF 351"}
    course = load(ctx).courses["INF351"]
    assert course.sections == [] and course.links_known is False
    assert load(ctx).courses["CSC201"].sections  # the others were fine
    sdu.sections_down = set()
    sdu.requests.clear()
    assert load(ctx).courses["INF351"].sections  # asked again, not remembered as empty
    assert len(_asked(sdu, "/api/courses/sections/INF 351")) == 1


def test_a_second_load_is_served_from_the_caches(ctx, sdu):
    load(ctx)
    sdu.calls.clear()
    load(ctx)
    assert sdu.calls == []


def test_the_shared_cache_key_includes_the_programs_params(ctx, sdu):
    other = _linked_sections()
    other["courses"][0]["quota"] = 999
    sdu.sections[("INF 351", "20000")] = other
    assert load(ctx).courses["INF351"].sections[0].capacity == 30

    other_program = [dict(r) for r in ROWS]
    other_program[4] = _row("INF 351", "Databases", 4, sections_action=_sections_action("INF 351", prog_code="20000"))
    sdu.rows = other_program
    sdu_live.personal_cache.clear()  # another student's course list; the sections cache is shared
    sdu.requests.clear()
    assert load(ctx).courses["INF351"].sections[0].capacity == 999
    assert len(_asked(sdu, "/api/courses/sections/INF 351")) == 1

    sdu.rows = ROWS
    sdu_live.personal_cache.clear()
    sdu.requests.clear()
    assert load(ctx).courses["INF351"].sections[0].capacity == 30  # the first program's entry is still there
    assert not _asked(sdu, "/api/courses/sections/INF 351")


def test_the_shared_cache_holds_no_message(ctx):
    load(ctx)
    cached = [s for _, value in sdu_live.sections_cache._entries.values() for s in value]
    assert cached and not any("message" in s.model_dump() or "Aigerim" in s.model_dump_json() for s in cached)


# ---------- refresh ----------

@pytest.fixture
def clock(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(sdu_live, "_mono", lambda: now[0])
    return now


def test_a_plain_load_never_sends_refresh(ctx, sdu):
    load(ctx)
    assert not any("refresh" in params for _, params in sdu.requests)


def test_refresh_is_sent_for_the_list_and_every_sections_call_and_marks_the_seats(ctx, sdu, clock):
    data = load(ctx, refresh=True)
    assert [p for path, p in sdu.requests if path == "/api/student-courses"] == [{"refresh": "true"}]
    sections_calls = _asked(sdu, "/api/courses/sections/")
    assert len(sections_calls) == 3 and all(p["refresh"] == "true" for _, p in sections_calls)
    assert not any("refresh" in p for _, p in _asked(sdu, "/api/courses/electives/"))  # that endpoint has none
    sections = [s for c in data.courses.values() for s in c.sections]
    assert sections and all(s.forced and s.fetched_at for s in sections)
    assert data.seats_checked_at == max(s.fetched_at for s in sections)


def test_seats_checked_at_is_none_until_a_forced_refresh(ctx):
    assert load(ctx).seats_checked_at is None


def test_refresh_rate_limits_reuse_the_last_forced_result(ctx, sdu, clock):
    first = load(ctx, refresh=True)
    sdu.requests.clear()
    again = load(ctx, refresh=True)  # same instant
    clock[0] += 59
    again2 = load(ctx, refresh=True)
    assert sdu.requests == []
    assert again.seats_checked_at == again2.seats_checked_at == first.seats_checked_at

    clock[0] += 2  # 61 s: sections may be forced again, the course list may not (15 min)
    load(ctx, refresh=True)
    assert not _asked(sdu, "/api/student-courses")
    assert len(_asked(sdu, "/api/courses/sections/")) == 3

    sdu.requests.clear()
    clock[0] += 15 * 60
    load(ctx, refresh=True)
    assert len(_asked(sdu, "/api/student-courses")) == 1


def test_a_plain_load_right_after_a_refresh_keeps_the_forced_seats(ctx, sdu, clock):
    forced = load(ctx, refresh=True)
    sdu.calls.clear()
    plain = load(ctx)
    assert sdu.calls == []
    assert plain.seats_checked_at == forced.seats_checked_at
    clock[0] += 121  # past the shared cache's fresh time: the forced result no longer stands in for it
    assert load(ctx).seats_checked_at is None


def test_a_failed_forced_fetch_is_retried_not_remembered(ctx, sdu, clock):
    sdu.sections_down = {"INF 351"}
    assert load(ctx, refresh=True).courses["INF351"].sections == []
    sdu.sections_down = set()
    assert load(ctx, refresh=True).courses["INF351"].sections


# ---------- the read-only allowlist ----------

@pytest.mark.parametrize("path", [
    "/api/student-courses", "/api/student-courses/unpassed", "/api/sdu/profile",
    "/api/courses/sections/INF%20351", "/api/courses/electives/INF%203XX"])
def test_allowed_paths_pass(path):
    _check_allowed("GET", path)


@pytest.mark.parametrize("method,path", [
    ("POST", "/api/student-courses"), ("DELETE", "/api/courses/sections/INF%20351"), ("PUT", "/api/sdu/profile"),
    ("GET", "/auth/me"), ("GET", "/api/courses/confirm"), ("GET", "/api/courses/drop"),
    ("GET", "/api/student-coursesX"), ("GET", "/api/courses/sections/"), ("GET", "/api/courses/sections"),
    ("GET", "/api/courses/sections/../../auth/me"), ("GET", "/api/courses/sections/%2e%2e/%2e%2e/auth/me"),
    ("GET", "/api/courses/sections/INF%2F351"), ("GET", "/api/courses/sections/INF%5C351"),
    ("GET", "/api/courses/sections/INF351?x=1"), ("GET", "/api/courses/sections/INF351#x"),
    ("GET", "//api/student-courses"), ("GET", "api/student-courses"), ("GET", "http://evil.test/api/student-courses")])
def test_everything_else_is_refused(method, path):
    with pytest.raises(_Forbidden):
        _check_allowed(method, path)


def test_a_refused_request_is_never_sent(sdu):
    with pytest.raises(_Forbidden):
        sdu_live._get("/api/courses/drop", TOKEN)
    assert sdu.calls == []


def test_actions_outside_the_allowlist_are_not_followed(ctx, sdu):
    rows = [dict(r) for r in ROWS]
    rows[4] = _row("INF 351", "Databases", 4, sections_action={"endpoint": "/api/courses/drop", "params": {"did": "1"}})
    rows[6] = _row("INF 3XX", "x", 4, course_type="elective",
                   elective_action={"endpoint": "/api/courses/confirm", "params": {}})
    sdu.rows = rows
    data = load(ctx)
    assert data.courses["INF351"].sections == [] and data.elective_options[(4, "INF3XX")] is None
    assert not [path for path in sdu.calls if path in ("/api/courses/drop", "/api/courses/confirm")]


# ---------- errors and secrets ----------

def test_a_dead_token_ends_the_session_with_a_401(ctx, sdu):
    sdu.reject = True
    with pytest.raises(HTTPException) as caught:
        load(ctx)
    assert caught.value.status_code == 401 and caught.value.detail["error"] == "sdu_session_expired"


def test_an_ended_session_leaves_nothing_of_the_student_behind(ctx, sdu, clock):
    load(ctx, refresh=True)
    row_id = ctx[0].scalar(select(SduSession.id))
    assert any(k.startswith(row_id) for k in sdu_live.personal_cache._entries) and sdu_live._forced._entries
    sdu.reject = True
    clock[0] += 3600
    with pytest.raises(HTTPException):
        load(ctx, refresh=True)
    assert not any(k.startswith(row_id) for k in sdu_live.personal_cache._entries)
    assert not [k for k in sdu_live._forced._entries if k[1] == row_id]


def test_an_unreachable_sdu_is_a_502_without_the_token(ctx, monkeypatch, caplog):
    def down(request):
        raise httpx.ConnectError(f"down {request.headers['Authorization']}")

    monkeypatch.setattr("bytan.sdu_platform.transport", httpx.MockTransport(down))
    with caplog.at_level(logging.DEBUG), pytest.raises(HTTPException) as caught:
        load(ctx)
    assert caught.value.status_code == 502 and caught.value.detail["error"] == "sdu_unavailable"
    assert TOKEN not in str(caught.value.detail) and TOKEN not in caplog.text


def test_failures_log_no_token(ctx, sdu, caplog):
    sdu.sections_down = {"INF 351"}
    sdu.electives["HUM 2XX"] = 502
    with caplog.at_level(logging.DEBUG):
        load(ctx)
    assert "sections unavailable" in caplog.text and "elective options unavailable" in caplog.text
    assert TOKEN not in caplog.text


# ---------- load() is unchanged ----------

def test_load_still_returns_the_plan_without_links(ctx, sdu):
    loaded = sdu_live.load(*ctx)
    assert loaded.study_plan == ["INF351", "CSC201"]
    assert loaded.in_progress == ["INF281"]
    assert {s.id: s.children for s in loaded.catalog.get("INF351").sections}["INF351-01N"] == []
    assert loaded.catalog.get("INF351").links_known is False
