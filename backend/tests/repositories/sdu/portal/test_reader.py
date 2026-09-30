"""PortalReader and SduLiveRepository against a fake transport (no network)."""

from __future__ import annotations

import json

import pytest

from app.core.errors import DataUnavailableError, NotFoundError, SduSessionExpiredError
from app.domain.models import CourseKind
from app.repositories.sdu.live import LIVE_STUDENT_ID, SduLiveRepository
from app.repositories.sdu.portal.curriculum import extract_html, parse_curriculum
from app.repositories.sdu.portal.http import looks_like_login_page
from app.repositories.sdu.portal.reader import (
    ALLOWED_POST_ACTIONS,
    ForbiddenPortalRequestError,
    PortalReader,
)
from app.repositories.sdu.portal.requisites import build_prerequisite_rules, parse_requisite_codes
from tests.repositories.sdu.portal.fakes import (
    LOGIN_PAGE,
    FakePortal,
    curriculum_html,
    row,
    semester,
    unreachable,
)

FORBIDDEN = {"AddCourse", "DeleteCourse", "DropCourse", "StudConfirm", "StudentCancelConfirmedReg"}


def _repo(portal: FakePortal) -> SduLiveRepository:
    return SduLiveRepository(PortalReader(portal))


def test_track_is_the_selected_option():
    assert PortalReader(FakePortal()).track_id() == "9"


def test_curriculum_rows_carry_grade_type_and_actions():
    rows = {row.portal_code: row for row in PortalReader(FakePortal()).curriculum()}

    assert rows["ZZZ 101"].grade == "A" and rows["ZZZ 101"].passed
    assert rows["ZZZ 102"].grade == "F" and not rows["ZZZ 102"].passed
    assert rows["ZZZ 201"].grade == "IP" and not rows["ZZZ 201"].passed
    assert rows["ZZZ 202"].sections_action and not rows["ZZZ 202"].elective_action
    assert rows["ZZZ 3XX"].elective_action and rows["ZZZ 3XX"].course_type == "elective"
    assert rows["ZZZ 202"].semester == 2 and rows["ZZZ 202"].credits == 3


def test_plain_html_and_json_wrapped_html_parse_the_same():
    html = curriculum_html()

    assert parse_curriculum(html) == parse_curriculum(json.dumps({"DATA": html}))
    assert parse_curriculum("﻿" + json.dumps({"DATA": html})) == parse_curriculum(html)
    assert extract_html("") == ""


def test_live_repository_maps_the_curriculum_onto_domain_models():
    repo = _repo(FakePortal())

    student = repo.default_student()
    catalog = repo.catalog()

    assert student.id == LIVE_STUDENT_ID
    assert {c.code: (c.grade, c.passed) for c in student.completed} == {
        "ZZZ101": ("A", True),
        "ZZZ102": ("F", False),
        "ZZZ201": ("IP", False),
    }
    assert student.study_plan == ("ZZZ202", "ZZZ203")
    assert student.year == 1
    assert student.credit_limit is None
    assert set(catalog.courses) == {"ZZZ101", "ZZZ102", "ZZZ201", "ZZZ202", "ZZZ203", "ZZZ301"}
    assert catalog.courses["ZZZ101"].kind is CourseKind.MANDATORY
    assert catalog.courses["ZZZ102"].credits == 4


def test_sections_come_from_search_course_for_each_offered_course():
    portal = FakePortal()

    catalog = _repo(portal).catalog()

    assert set(catalog.sections) == {"ZZZ202-01N", "ZZZ203-01N"}
    searches = [p for p in portal.posts if p["action"] == "SearchCourse"]
    assert [p["dk"] for p in searches] == ["ZZZ 202", "ZZZ 203"]
    assert all(p["track"] == "TRACK0" for p in searches)


def test_the_portal_is_read_once_per_repository():
    portal = FakePortal()
    repo = _repo(portal)

    repo.catalog()
    repo.default_student()
    repo.student(LIVE_STUDENT_ID)

    assert len(portal.gets) == 1
    assert sum(p["action"] == "ShowSearchTypesChanged" for p in portal.posts) == 1


def test_unknown_student_id_is_not_found():
    with pytest.raises(NotFoundError):
        _repo(FakePortal()).student("student-other")


def test_parseable_requisites_become_rules_and_the_rest_are_left_out():
    rules = _repo(FakePortal()).catalog().prerequisites

    assert rules["ZZZ201"].requires == ("ZZZ101",)
    assert rules["ZZZ202"].requires == ("ZZZ101",)
    assert "ZZZ203" not in rules  # "ZZZ 101 or ZZZ 102" is not read at all


@pytest.mark.parametrize(
    "text,expected",
    [
        ("INF 271", ["INF271"]),
        ("INF 271, css105 ; MAT 101", ["INF271", "CSS105", "MAT101"]),
        ("INF 271, INF 271", ["INF271"]),
        ("INF 271 or CSS 105", None),
        ("INF 271 and CSS 105", None),
        ("(INF 271, CSS 105)", None),
        ("Co-requisite: INF 271", None),
        ("", None),
        (None, None),
    ],
)
def test_requisite_text_parses_only_when_it_is_nothing_but_codes(text, expected):
    assert parse_requisite_codes(text) == expected


def test_a_requisite_outside_the_curriculum_or_on_itself_leaves_no_rule():
    rules = build_prerequisite_rules(
        {"AAA100": "BBB200", "AAA101": "AAA 101", "AAA102": "AAA 100"},
        ["AAA100", "AAA101", "AAA102"],
    )

    assert set(rules) == {"AAA102"}


def test_a_prerequisite_cycle_is_a_data_error_not_a_silent_drop():
    cyclic = curriculum_html().replace(
        "<td class='clsTd'>A</td><td class='clsTd'></td>",
        "<td class='clsTd'>A</td><td class='clsTd'><span title='ZZZ 201'>x</span></td>",
    )

    with pytest.raises(DataUnavailableError):
        _repo(FakePortal(curriculum=cyclic)).catalog()


def test_login_page_on_the_course_reg_page_means_the_session_expired():
    class Expired(FakePortal):
        def get(self, params):
            return LOGIN_PAGE

    with pytest.raises(SduSessionExpiredError):
        _repo(Expired()).catalog()


def test_login_page_in_a_post_response_means_the_session_expired():
    class Expired(FakePortal):
        def post(self, data):
            return LOGIN_PAGE

    with pytest.raises(SduSessionExpiredError):
        _repo(Expired()).default_student()


def test_transport_failure_is_data_unavailable_with_no_fixture_fallback():
    with pytest.raises(DataUnavailableError):
        _repo(FakePortal(error=unreachable())).catalog()


def test_unreadable_sections_are_a_data_error():
    portal = FakePortal(sections={"ZZZ 202": "{not json", "ZZZ 203": "{}"})

    with pytest.raises(DataUnavailableError):
        _repo(portal).catalog()


def test_login_markers():
    assert looks_like_login_page("<form action='loginAuth.php'>")
    assert looks_like_login_page("<a class=loginLink>")
    assert looks_like_login_page("<title>SDU Student Portal</title>")
    assert not looks_like_login_page("<title>SDU Student Portal</title> logout.php")
    assert not looks_like_login_page(curriculum_html())


def test_reader_only_ever_sends_the_allowed_read_actions():
    portal = FakePortal()
    _repo(portal).catalog()

    sent = {p["action"] for p in portal.posts}
    assert sent == ALLOWED_POST_ACTIONS
    assert not sent & FORBIDDEN
    assert all(g == {"mod": "course_reg"} for g in portal.gets)


@pytest.mark.parametrize("action", [*sorted(FORBIDDEN), ""])
def test_reader_refuses_any_other_action_before_sending(action):
    portal = FakePortal()
    reader = PortalReader(portal)

    with pytest.raises(ForbiddenPortalRequestError):
        reader._post({"mod": "course_reg", "action": action})
    with pytest.raises(ForbiddenPortalRequestError):
        reader._post({"mod": "other", "action": "SearchCourse"})

    assert portal.posts == []


def test_semicolonless_nbsp_in_plain_html_is_read_as_whitespace():
    html = semester(
        1,
        row("ZZZ 101", "Fake Basics", 3, "&nbspA-", style="color:#009900"),
        row("ZZZ 102", "Fake Maths", 3, "&nbspIP", style="color:#009900"),
        row("ZZZ 103", "Fake Extras", 3, "&nbsp"),
        row("ZZZ 104", "Fake Rest", 3, ""),
    )

    rows = {r.portal_code: r for r in parse_curriculum(html)}

    assert rows["ZZZ 101"].grade == "A-" and rows["ZZZ 101"].passed
    assert rows["ZZZ 102"].grade == "IP" and not rows["ZZZ 102"].passed
    assert rows["ZZZ 103"].grade is None
    assert rows["ZZZ 104"].grade is None


@pytest.mark.parametrize(
    "body",
    [
        "",
        "   ",
        "<html><body><h1>Internal error</h1></body></html>",
        "not markup at all",
        '{"CODE": "1", "DATA": ""}',
        semester(1),
        semester(1, "<tr><td class='clsTd'>only</td></tr>"),
    ],
)
def test_a_page_with_no_parseable_rows_is_a_data_error(body):
    with pytest.raises(DataUnavailableError):
        parse_curriculum(body)


def test_one_malformed_row_is_skipped_but_a_wholly_unreadable_semester_raises():
    good = row("ZZZ 101", "Fake Basics", 3, "A")
    short = "<tr><td class='clsTd'>x</td></tr>"

    assert [r.portal_code for r in parse_curriculum(semester(1, good, short))] == ["ZZZ 101"]
    with pytest.raises(DataUnavailableError):
        parse_curriculum(semester(1, good) + semester(2, short))


def test_an_empty_curriculum_is_never_served_as_an_empty_transcript():
    with pytest.raises(DataUnavailableError):
        _repo(FakePortal(curriculum="<html></html>")).default_student()


def test_a_curriculum_where_no_row_has_credits_is_a_data_error():
    unpriced = row("ZZZ 101", "Fake Basics", 3, "A").replace(
        "<td class='clsTd'>3</td>", "<td class='clsTd'></td>"
    )

    with pytest.raises(DataUnavailableError):
        _repo(FakePortal(curriculum=semester(1, unpriced))).catalog()
