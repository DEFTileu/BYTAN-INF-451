"""GET /api/catalog for an SDU account, through sdu_live.load_curriculum on the fake SDU platform."""

from urllib.parse import quote

import pytest

from tests.sdu_fake import _fresh_cache, sdu, sign_in  # noqa: F401  (fixtures)


def _sections(code):
    return {"endpoint": f"/api/courses/sections/{quote(code)}", "params": {}}


def _electives(code, muf):
    return {"endpoint": f"/api/courses/electives/{quote(code)}",
            "params": {"elective_code": code, "muf_sq_id": muf, "group_title": "Technical electives"}}


def _row(code, name, semester, grade=None, **extra):
    return {"course_code": code, "course_name": name, "credits": 5, "course_type": "mandatory",
            "semester": semester, "grade": grade, "passed": grade not in (None, "IP", "F"), **extra}


def _node(code, schedule):
    return {"id": f"{code}N", "code": code, "section": "01", "type": "N", "teacher": None, "quota": 30,
            "stud_count": 10, "schedule": schedule, "labs": []}


def _option(code, name):
    return {"code": code, "name": name, "credits": "5", "ects": "8", "language": "English", "available": True,
            "action": _sections(code)}


HISTORY = [_row("MAT 161", "Calculus", 1, "B"), _row("INF 271", "PMIS", 2, "A"), _row("INF 281", "Running now", 3, "IP")]
# Semester 4 is the planned one. Registration is open: the portal offers sections and elective options.
OPEN = HISTORY + [
    _row("INF 351", "Databases", 4, sections_action=_sections("INF 351")),
    _row("INF 3XX", "Technical elective", 4, course_type="elective", elective_action=_electives("INF 3XX", "77")),
]
# The same study plan before the window opens: no action on any row.
CLOSED = HISTORY + [
    _row("INF 351", "Databases", 4), _row("INF 352", "Networks", 4),
    _row("INF 3XX", "Technical elective", 4, course_type="elective"),
    _row("INF 451", "Capstone", 5),
]


@pytest.fixture
def catalog(client, sdu):
    sign_in(client, sdu)
    sdu.rows = OPEN
    sdu.sections = {"INF 351": {"courses": [_node("INF 351", "2.10:30")]},
                    "INF 361": {"courses": [_node("INF 361", "1.09:30")]},
                    "INF 362": {"courses": [_node("INF 362", "3.11:30")]}}
    sdu.electives = {"INF 3XX": {"77": [_option("INF 361", "Machine Learning"), _option("INF 362", "Security")]}}
    return lambda **params: client.get("/api/catalog", params=params)


def codes(response):
    assert response.status_code == 200, response.text
    return [c["code"] for c in response.json()["courses"]]


def test_an_open_window_lists_the_planned_semester_and_its_elective_options(catalog):
    body = catalog().json()
    assert [c["code"] for c in body["courses"]] == ["INF351", "INF361", "INF362"]
    assert (body["program"], body["total"], body["notices"]) == ("Information Systems", 3, [])
    assert all(len(c["sections"]) == 1 for c in body["courses"])
    option = body["courses"][1]
    assert (option["kind"], option["department"], option["elective_group"]) == ("elective", "", "Technical electives")


def test_sdu_has_no_departments_and_offers_the_elective_group_instead(catalog):
    filters = catalog().json()["filters"]
    assert filters["departments"] == [] and filters["elective_groups"] == ["Technical electives"]
    assert filters["weekdays"] == ["mon", "tue", "wed"]
    assert codes(catalog(elective_group="Technical electives", weekday="wed")) == ["INF362"]


def test_before_the_window_opens_the_planned_semester_is_still_listed(catalog, sdu):
    sdu.rows = CLOSED
    body = catalog().json()
    assert [(c["code"], c["title"], c["credits"], c["sections"]) for c in body["courses"]] == [
        ("INF351", "Databases", 5, []), ("INF352", "Networks", 5, [])]
    assert body["notices"] == ["electives_not_listed"]
    assert body["filters"]["weekdays"] == []


def test_a_passed_or_running_course_is_not_listed_even_when_the_portal_gives_it_sections(catalog, sdu):
    sdu.rows = [_row("MAT 161", "Calculus", 1, "B"),
                _row("INF 271", "PMIS", 2, "A", sections_action=_sections("INF 271")),
                _row("INF 281", "Running now", 3, "IP", sections_action=_sections("INF 281")),
                _row("INF 351", "Databases", 4, sections_action=_sections("INF 351"))]
    sdu.sections = {code: {"courses": [_node(code, "2.10:30")]} for code in ("INF 271", "INF 281", "INF 351")}
    assert codes(catalog()) == ["INF351"]


def test_elective_options_that_fail_to_load_are_reported_not_hidden(catalog, sdu):
    sdu.electives = {"INF 3XX": 502}
    body = catalog().json()
    assert [c["code"] for c in body["courses"]] == ["INF351"]
    assert body["notices"] == ["electives_unavailable"]


def test_sections_that_fail_to_load_are_reported_not_hidden(catalog, sdu):
    sdu.sections_down = {"INF 351"}
    body = catalog().json()
    assert next(c for c in body["courses"] if c["code"] == "INF351")["sections"] == []
    assert body["notices"] == ["sections_unavailable"]


def test_an_ended_sdu_session_is_a_401(catalog, sdu):
    sdu.reject = True
    response = catalog()
    assert response.status_code == 401 and response.json()["error"] == "sdu_session_expired"
