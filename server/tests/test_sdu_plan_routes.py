"""An SDU account through the real plan routes: sdu_live.load_curriculum -> PlanService -> /api/terms, /api/plan."""

from urllib.parse import quote

import pytest

from tests.sdu_fake import _fresh_cache, sdu, sign_in  # noqa: F401  (fixtures)

PROG = {"prog_code": "10103", "prog_year": 2025, "prog_track": "TRACK0"}


def _sections(code, **extra):
    return {"endpoint": f"/api/courses/sections/{quote(code)}", "params": {**PROG, **extra}}


def _electives(code, muf):
    return {"endpoint": f"/api/courses/electives/{quote(code)}",
            "params": {"elective_code": code, "muf_sq_id": muf, "group_title": "Technical electives", **PROG}}


def _row(code, name, semester, grade=None, **extra):
    return {"course_code": code, "course_name": name, "credits": 5, "course_type": "mandatory",
            "semester": semester, "grade": grade, "passed": grade not in (None, "IP", "F"), **extra}


# Semester 4 is the default term. Semester 3 still has an open slot of the same code (an "earlier" slot the plan can
# add), so INF3XX exists in two semesters and the plan keys them INF3XX and INF3XX@3.
ROWS = [
    _row("MAT 161", "Calculus", 1, "B"),
    _row("INF 271", "PMIS", 2, "A"),
    _row("INF 281", "Running now", 3, "IP"),
    _row("INF 3XX", "Technical elective", 3, course_type="elective", elective_action=_electives("INF 3XX", "55")),
    _row("INF 351", "Databases", 4, sections_action=_sections("INF 351")),
    _row("INF 3XX", "Technical elective", 4, course_type="elective", elective_action=_electives("INF 3XX", "77")),
]


def _node(code, kind, schedule, **extra):
    return {"id": f"{code}{kind}", "code": code, "section": "01", "type": kind, "teacher": None, "quota": 30,
            "stud_count": 10, "schedule": schedule, "labs": [], **extra}


def _option(code, name):
    return {"code": code, "name": name, "credits": "5", "ects": "8", "language": "English", "available": True,
            "action": _sections(code)}


@pytest.fixture
def plan(client, sdu):
    sign_in(client, sdu)
    sdu.rows = ROWS
    sdu.sections = {"INF 351": {"courses": [_node("INF 351", "N", "2.10:30")]},
                    "INF 361": {"courses": [_node("INF 361", "N", "1.09:30")]},
                    "INF 362": {"courses": [_node("INF 362", "N", "3.11:30")]},
                    "INF 371": {"courses": [_node("INF 371", "N", "4.13:30")]}}
    sdu.electives = {"INF 3XX": {"77": [_option("INF 361", "Machine Learning"), _option("INF 362", "Security")],
                                 "55": [_option("INF 371", "Compilers")]}}
    sdu.requests.clear()
    return client


def test_terms_lists_the_default_term(plan):
    body = plan.get("/api/terms").json()
    assert body["default_term_id"] == "s4"
    assert [t["term_id"] for t in body["terms"] if t["is_default"]] == ["s4"]


def test_plan_reads_for_an_sdu_account(plan):
    response = plan.get("/api/plan", params={"term": "s4"})
    assert response.status_code == 200
    view = response.json()
    assert view["term"]["source"] == "sdu" and view["term"]["mode"] == "live"
    assert [c["code"] for c in view["courses"]] == ["INF351"]
    assert [s["code"] for s in view["slots"]] == ["INF3XX"]  # this semester's slots; the 3rd's is a candidate
    assert "INF3XX@3" in [c["slot_key"] for c in view["candidates"]]
    assert not any(i["code"] == "electives_unavailable" for i in view["issues"])


def test_a_slot_lists_its_options(plan):
    body = plan.get("/api/plan/electives/INF3XX", params={"term": "s4"}).json()
    assert body["slot"] == "INF3XX"
    assert sorted(f["code"] for f in body["ranked"] + body["unavailable"]) == ["INF361", "INF362"]


def test_one_slot_code_in_two_semesters_keeps_each_semesters_options(plan):
    own = plan.get("/api/plan/electives/INF3XX", params={"term": "s4"}).json()
    earlier = plan.get("/api/plan/electives/INF3XX@3", params={"term": "s4"})
    assert earlier.status_code == 200
    assert [f["code"] for f in earlier.json()["ranked"] + earlier.json()["unavailable"]] == ["INF371"]
    assert "INF371" not in [f["code"] for f in own["ranked"] + own["unavailable"]]


def test_choose_elective_applies(plan):
    version = plan.get("/api/plan", params={"term": "s4"}).json()["version"]
    body = plan.post("/api/plan/ops", params={"term": "s4"}, json={
        "expected_version": version, "ops": [{"op": "choose_elective", "slot": "INF3XX", "code": "INF361"}]}).json()
    assert [(r["status"], r["ref"]) for r in body["results"]] == [("applied", "INF3XX")]
    assert body["diff"]["courses_added"] == ["INF361"]
    assert [s["choice"] for s in body["view"]["slots"] if s["code"] == "INF3XX"] == ["INF361"]
    assert "INF361-01N" in body["view"]["timetable"]["section_ids"]


def test_choose_elective_in_the_other_semesters_slot_uses_its_own_options(plan):
    version = plan.get("/api/plan", params={"term": "s4"}).json()["version"]
    ops = [{"op": "choose_elective", "slot": "INF3XX@3", "code": "INF361"},  # an option of the 4th semester's slot
           {"op": "choose_elective", "slot": "INF3XX@3", "code": "INF371"}]
    results = plan.post("/api/plan/ops", params={"term": "s4"}, json={"expected_version": version, "ops": ops}).json()["results"]
    assert [(r["status"], r.get("reason")) for r in results] == [("rejected", "not_an_option"), ("applied", None)]


def test_refresh_reaches_sdu_platform_with_refresh_true(plan, sdu):
    plan.get("/api/plan", params={"term": "s4"})
    assert not any("refresh" in params for _, params in sdu.requests)
    sdu.requests.clear()
    response = plan.post("/api/plan/refresh", params={"term": "s4"})
    assert response.status_code == 200
    assert [p for path, p in sdu.requests if path == "/api/student-courses"] == [{"refresh": "true"}]
    sections = [p for path, p in sdu.requests if path.startswith("/api/courses/sections/")]
    assert sections and all(p["refresh"] == "true" for p in sections)
    body = response.json()  # SeatRefresh: the fresh view plus the seats that changed
    assert body["view"]["seats_checked_at"] is not None
    assert isinstance(body["changed"], list)


def test_admin_metadata_uses_own_live_catalog_and_electives(plan, sdu, monkeypatch):
    from dataclasses import replace

    from bytan import security
    from bytan.config import settings

    account_id = plan.get("/api/auth/me").json()["id"]
    monkeypatch.setattr(security, "settings", lambda: replace(settings(), admin_account_ids=frozenset({account_id})))
    courses = plan.get("/api/admin/courses").json()
    assert all(set(c) == {"code", "title", "credits"} for c in courses)
    assert {c["code"] for c in courses} == {"MAT161", "INF271", "INF281", "INF351", "INF361", "INF362", "INF371"}
    assert not any("/sections/" in path for path, _ in sdu.requests)
    assert plan.patch("/api/admin/courses/INF451", json={"title": "Demo only"}).status_code == 404
    assert plan.patch("/api/admin/courses/INF361", json={"credits": 8}).json()["credits"] == 8
    opts = plan.get("/api/plan/electives/INF3XX", params={"term": "s4"}).json()
    assert next(c["credits"] for c in opts["ranked"] + opts["unavailable"] if c["code"] == "INF361") == 8
    original = plan.get("/api/courses/INF351").json()
    patched = plan.patch("/api/admin/courses/INF351", json={"title": "Edited databases"})
    assert patched.json() == {"code": "INF351", "credits": 5, "title": "Edited databases"}
    assert plan.get("/api/courses/INF351").json() == {**original, "title": "Edited databases"}
    assert plan.get("/api/courses/INF361").status_code == 404  # option only in the semester planner
