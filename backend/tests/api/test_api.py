"""API layer: status codes, validation, the error envelope, and the contract's shape."""

from __future__ import annotations

import json

from app.core.config import FIXTURES_DIR
from app.domain.models import SectionKind, Weekday
from tests.api.timetable_catalogs import serving_sections
from tests.conftest import section as hand_section
from tests.conftest import slot


def test_health_reports_the_data_source(client):
    response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["data_source"] in {"fixture", "live"}


def test_list_courses_is_paginated(client):
    response = client.get("/api/v1/courses", params={"limit": 3})

    assert response.status_code == 200
    body = response.json()
    assert len(body["items"]) == 3
    assert body["total"] > 3
    assert body["limit"] == 3


def test_search_filters_by_code_or_title(client):
    by_code = client.get("/api/v1/courses", params={"search": "INF451"}).json()
    by_title = client.get("/api/v1/courses", params={"search": "databases"}).json()

    assert [c["code"] for c in by_code["items"]] == ["INF451"]
    assert [c["code"] for c in by_title["items"]] == ["INF264"]


def test_filter_by_credits_returns_only_matching_courses(client):
    courses_by_credits = _fixture_rows("courses")
    credits_to_test = 5
    expected = {c["code"] for c in courses_by_credits if c["credits"] == credits_to_test}

    response = client.get("/api/v1/courses", params={"credits": credits_to_test, "limit": 200})
    body = response.json()

    assert response.status_code == 200
    assert body["total"] == len(expected)
    returned = {c["code"] for c in body["items"]}
    assert returned == expected


def test_filter_by_weekday_returns_only_courses_with_sections_on_that_day(client):
    sections_data = _fixture_rows("sections")
    weekday_to_test = "monday"
    course_codes_with_day = {
        s["course_code"]
        for s in sections_data
        if any(slot["weekday"] == weekday_to_test for slot in s["slots"])
    }

    response = client.get("/api/v1/courses", params={"weekday": weekday_to_test, "limit": 200})
    body = response.json()

    assert response.status_code == 200
    assert body["total"] == len(course_codes_with_day)
    returned = {c["code"] for c in body["items"]}
    assert returned == course_codes_with_day


def test_filters_combine_as_intersection(client):
    courses_by_credits = _fixture_rows("courses")
    sections_data = _fixture_rows("sections")
    credits_to_test = 5
    weekday_to_test = "monday"
    courses_with_credits = {
        c["code"] for c in courses_by_credits if c["credits"] == credits_to_test
    }
    courses_with_day = {
        s["course_code"]
        for s in sections_data
        if any(slot["weekday"] == weekday_to_test for slot in s["slots"])
    }
    expected = courses_with_credits & courses_with_day

    response = client.get(
        "/api/v1/courses",
        params={"credits": credits_to_test, "weekday": weekday_to_test, "limit": 200},
    )
    body = response.json()

    assert response.status_code == 200
    assert body["total"] == len(expected)
    returned = {c["code"] for c in body["items"]}
    assert returned == expected


def test_filter_with_no_results(client):
    response = client.get("/api/v1/courses", params={"credits": 999})

    body = response.json()
    assert response.status_code == 200
    assert body["items"] == []
    assert body["total"] == 0


def test_invalid_weekday_returns_422(client):
    response = client.get("/api/v1/courses", params={"weekday": "mondey"})

    assert response.status_code == 422


def test_weekday_keeps_a_course_if_any_one_of_its_sections_meets_that_day(client):
    sections = _fixture_rows("sections")
    per_course = {}
    for s in sections:
        per_course.setdefault(s["course_code"], []).append(
            any(slot["weekday"] == "monday" for slot in s["slots"])
        )
    mixed = sorted(code for code, flags in per_course.items() if any(flags) and not all(flags))
    never = sorted(code for code, flags in per_course.items() if not any(flags))
    assert mixed and never

    returned = _codes(client, weekday="monday")

    assert set(mixed) <= returned
    assert returned.isdisjoint(never)


def test_weekday_combines_with_search_as_an_intersection(client):
    matching_search = {
        c["code"]
        for c in _fixture_rows("courses")
        if "inf" in c["code"].casefold() or "inf" in c["title"].casefold()
    }
    expected = matching_search & _codes_meeting_on("monday")
    assert expected and expected != matching_search

    assert _codes(client, weekday="monday", search="INF") == expected


def test_credits_combine_with_department_as_an_intersection(client):
    courses = _fixture_rows("courses")
    department = "Mathematics"
    expected = {
        c["code"] for c in courses if c.get("department") == department and c["credits"] == 5
    }
    in_department = {c["code"] for c in courses if c.get("department") == department}
    assert expected and expected != in_department

    assert _codes(client, department=department, credits=5) == expected


def test_filter_total_stays_correct_under_pagination(client):
    expected = {c["code"] for c in _fixture_rows("courses") if c["credits"] == 5}
    assert len(expected) > 3

    seen = []
    for offset in range(0, len(expected), 3):
        page = client.get(
            "/api/v1/courses", params={"credits": 5, "limit": 3, "offset": offset}
        ).json()
        assert page["total"] == len(expected)
        seen.extend(c["code"] for c in page["items"])

    assert len(seen) == len(set(seen))
    assert set(seen) == expected


def _codes(client, **params):
    body = client.get("/api/v1/courses", params={**params, "limit": 200}).json()
    assert body["total"] == len(body["items"])
    return {c["code"] for c in body["items"]}


def _codes_meeting_on(weekday):
    return {
        s["course_code"]
        for s in _fixture_rows("sections")
        if any(slot["weekday"] == weekday for slot in s["slots"])
    }


def _fixture_rows(name):
    with (FIXTURES_DIR / f"{name}.json").open(encoding="utf-8") as handle:
        return json.load(handle)


def _all_courses(client):
    body = client.get("/api/v1/courses", params={"limit": 200}).json()
    assert body["total"] == len(body["items"])
    return {c["code"]: c for c in body["items"]}


def test_every_listed_course_carries_its_sections_as_in_the_fixture(client):
    listed = _all_courses(client)
    rows = _fixture_rows("sections")

    assert set(listed) == {c["code"] for c in _fixture_rows("courses")}
    for row in rows:
        course = listed[row["course_code"]]
        shown = {s["id"]: s for s in course["sections"]}[row["id"]]
        assert shown["kind"] == row["kind"]
        assert shown["number"] == row["number"]
        assert shown["capacity"] == row["capacity"]
        assert shown["enrolled"] == row["enrolled"]
        assert shown["free_seats"] == max(row["capacity"] - row["enrolled"], 0)
        assert [(t["weekday"], t["start"][:5], t["end"][:5]) for t in shown["slots"]] == [
            (t["weekday"], t["start"], t["end"]) for t in row["slots"]
        ]
    assert sum(len(c["sections"]) for c in listed.values()) == len(rows)


KIND_DISPLAY_ORDER = ["N", "P", "L"]


def test_listed_sections_run_lecture_then_practice_then_lab(client):
    for course in _all_courses(client).values():
        keys = [KIND_DISPLAY_ORDER.index(s["kind"]) for s in course["sections"]]
        assert keys == sorted(keys), course["code"]


def test_one_course_sections_run_in_the_same_order_as_the_list(client):
    # The three endpoints reach the sections by different paths — the list sorts in the service,
    # the two single-course ones in the domain catalog — and a lab section tells them apart:
    # ordered by id alone, "…-01L" comes before "…-01N".
    for code in _all_courses(client):
        detail = client.get(f"/api/v1/courses/{code}").json()["sections"]
        listed = client.get(f"/api/v1/courses/{code}/sections").json()
        for sections in (detail, listed):
            keys = [KIND_DISPLAY_ORDER.index(s["kind"]) for s in sections]
            assert keys == sorted(keys), code


def test_listed_slots_run_by_weekday_then_start_time(client):
    days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
    for course in _all_courses(client).values():
        for section in course["sections"]:
            keys = [(days.index(t["weekday"]), t["start"]) for t in section["slots"]]
            assert keys == sorted(keys), section["id"]


def test_inf451_lists_both_a_lecture_and_a_practice(client):
    inf451 = _all_courses(client)["INF451"]
    assert {s["kind"] for s in inf451["sections"]} == {"N", "P"}


def test_a_course_without_sections_is_still_listed_with_an_empty_list(client):
    listed = _all_courses(client)
    with_sections = {row["course_code"] for row in _fixture_rows("sections")}
    without = [code for code in listed if code not in with_sections]

    assert without, "the synthetic fixture should keep at least one course with no sections"
    for code in without:
        assert listed[code]["sections"] == []


def test_paging_and_search_still_carry_sections(client):
    page = client.get("/api/v1/courses", params={"limit": 2, "offset": 1}).json()
    everything = client.get("/api/v1/courses", params={"limit": 200}).json()["items"]
    found = client.get("/api/v1/courses", params={"search": "INF451"}).json()["items"]

    assert [c["code"] for c in page["items"]] == [c["code"] for c in everything[1:3]]
    assert page["items"] == everything[1:3]
    assert [c["code"] for c in found] == ["INF451"]
    assert found[0]["sections"]


def test_unknown_course_returns_the_error_envelope(client):
    response = client.get("/api/v1/courses/NOPE404")

    assert response.status_code == 404
    error = response.json()["error"]
    assert error["code"] == "not_found"
    assert "NOPE404" in error["message"]


def test_course_detail_includes_sections_and_prerequisites(client):
    body = client.get("/api/v1/courses/INF451").json()

    assert body["code"] == "INF451"
    assert body["requires"] == ["INF351"]
    assert {s["kind"] for s in body["sections"]} == {"N", "P"}
    assert all("free_seats" in s for s in body["sections"])


def test_a_negative_eligibility_verdict_is_a_200_not_an_error(client):
    """ "You may not take this" is a result. Returning it as an HTTP error would make it
    indistinguishable from a broken request."""

    response = client.get("/api/v1/eligibility/INF451")

    assert response.status_code == 200
    body = response.json()
    assert body["eligible"] is False
    assert body["missing_prerequisites"] == ["INF351"]
    assert any(reason["blocking"] for reason in body["reasons"])


def test_eligibility_reasons_carry_stable_codes(client):
    body = client.get("/api/v1/eligibility/INF451").json()

    codes = {reason["code"] for reason in body["reasons"]}
    assert "missing_prerequisite" in codes


def test_selection_checks_all_requested_courses(client):
    response = client.post(
        "/api/v1/eligibility/check",
        json={"course_codes": ["INF271", "INF351", "MAT271", "INF372"]},
    )

    assert response.status_code == 200
    results = response.json()["results"]
    assert all(r["eligible"] for r in results)


def test_empty_selection_is_rejected_by_validation(client):
    response = client.post("/api/v1/eligibility/check", json={"course_codes": []})

    assert response.status_code == 422


def test_conflict_detection_finds_overlaps(client):
    response = client.post(
        "/api/v1/timetable/conflicts",
        json={"section_ids": ["INF271-01N", "INF451-01N"]},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["has_conflict"] is True
    assert body["conflicts"][0]["description"]


def test_conflict_detection_offers_alternative_sections(client):
    body = client.post(
        "/api/v1/timetable/conflicts",
        json={"section_ids": ["INF271-01N", "INF451-01N"]},
    ).json()

    by_section = {item["section_id"]: item for item in body["alternatives"]}
    assert set(by_section) == {"INF271-01N", "INF451-01N"}
    offered = by_section["INF271-01N"]
    assert (offered["course_code"], offered["kind"]) == ("INF271", "N")
    assert [s["id"] for s in offered["alternatives"]] == ["INF271-02N"]
    assert offered["alternatives"][0]["free_seats"] > 0
    assert offered["alternatives"][0]["slots"]
    assert by_section["INF451-01N"]["alternatives"] == []


def test_conflict_detection_on_a_clean_selection(client):
    body = client.post(
        "/api/v1/timetable/conflicts", json={"section_ids": ["INF351-01N", "INF372-01N"]}
    ).json()

    assert body["has_conflict"] is False
    assert body["conflicts"] == []
    assert body["alternatives"] == []


def test_conflict_detection_ignores_a_repeated_section_id(client):
    body = client.post(
        "/api/v1/timetable/conflicts", json={"section_ids": ["INF351-01N", "INF351-01N"]}
    ).json()

    assert body["has_conflict"] is False


def test_unknown_section_is_not_found(client):
    response = client.post("/api/v1/timetable/conflicts", json={"section_ids": ["NOPE-01N"]})

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_build_timetable_returns_ranked_options_with_their_scores(client):
    response = client.post(
        "/api/v1/timetable/build",
        json={
            "course_codes": ["INF271", "INF351", "MAT271", "INF372"],
            "preferences": {"earliest_start": "10:00", "preferred_free_days": ["friday"]},
            "limit": 3,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["found"] is True
    scores = [t["score"] for t in body["timetables"]]
    assert scores == sorted(scores, reverse=True)
    assert body["timetables"][0]["scores"], "a timetable must explain its own score"


def test_infeasible_timetable_is_a_200_naming_the_blocking_pair(client):
    with serving_sections(
        client,
        hand_section("A-01N", "A", SectionKind.LECTURE, slot(Weekday.MONDAY, "09:00", "11:00")),
        hand_section("B-01N", "B", SectionKind.LECTURE, slot(Weekday.MONDAY, "10:00", "12:00")),
    ):
        response = client.post("/api/v1/timetable/build", json={"course_codes": ["A", "B"]})

    assert response.status_code == 200
    body = response.json()
    assert body["found"] is False
    assert body["timetables"] == []
    assert len(body["blocking_pairs"]) == 1
    pair = body["blocking_pairs"][0]
    assert (pair["first_section_id"], pair["second_section_id"]) == ("A-01N", "B-01N")
    assert (pair["first_course"], pair["second_course"]) == ("A", "B")
    assert "overlaps" in pair["explanation"]
    assert [c["courses"] for c in body["blocking_course_sets"]] == [["A", "B"]]


def test_required_free_day_hard_constraint_excludes_sections_on_that_day(client):
    """INF372's only lecture meets on Wednesday, so a hard Wednesday day-off must make it
    unavailable — the request-level wiring of ``required_free_days`` into the domain."""

    response = client.post(
        "/api/v1/timetable/build",
        json={
            "course_codes": ["INF372"],
            "preferences": {"required_free_days": ["wednesday"]},
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["found"] is False
    assert body["unavailable_courses"] == ["INF372"]


def test_recommendations_carry_their_reasons(client):
    body = client.get("/api/v1/recommendations", params={"limit": 5}).json()

    assert body["items"]
    for item in body["items"]:
        assert item["reasons"], f"{item['course_code']} has no reason"
        assert item["signals"]


def test_recommendations_with_complete_data_say_so(client):
    body = client.get("/api/v1/recommendations").json()

    assert body["complete"] is True
    assert body["missing_data"] == []
    assert body["credit_budget"] == {"applied": False, "remaining_credits": None}


def test_recommendations_study_plan_courses_come_first(client):
    items = client.get("/api/v1/recommendations", params={"limit": 20}).json()["items"]
    plan = {"INF271", "INF351", "MAT271", "INF372"}
    flags = [item["course_code"] in plan for item in items]

    assert flags == sorted(flags, reverse=True)
    assert items[0]["course_code"] == "INF271"


def test_remaining_credits_reorders_and_is_echoed_back(client):
    default = client.get("/api/v1/recommendations", params={"limit": 20}).json()
    budgeted = client.get(
        "/api/v1/recommendations", params={"limit": 20, "remaining_credits": 5}
    ).json()

    assert budgeted["credit_budget"] == {"applied": True, "remaining_credits": 5}
    assert [i["course_code"] for i in default["items"]] != [
        i["course_code"] for i in budgeted["items"]
    ]
    assert {i["course_code"] for i in default["items"]} == {
        i["course_code"] for i in budgeted["items"]
    }
    fits = {
        i["course_code"]
        for i in budgeted["items"]
        if any(s["signal"] == "fits_credit_budget" for s in i["signals"])
    }
    assert fits and "INF351" not in fits  # INF351 is 6 credits


def test_remaining_credits_must_not_be_negative(client):
    response = client.get("/api/v1/recommendations", params={"remaining_credits": -1})

    assert response.status_code == 422


def test_recommendation_limit_is_validated(client):
    assert client.get("/api/v1/recommendations", params={"limit": 0}).status_code == 422
    assert client.get("/api/v1/recommendations", params={"limit": 500}).status_code == 422


def test_every_route_declares_an_explicit_operation_id(client):
    """The generated TypeScript client is named from these. FastAPI's default would produce
    list_courses_api_v1_courses_get."""

    schema = client.get("/openapi.json").json()

    for path, operations in schema["paths"].items():
        for method, operation in operations.items():
            operation_id = operation.get("operationId", "")
            assert operation_id, f"{method.upper()} {path} has no operationId"
            assert "__" not in operation_id and not operation_id.endswith(("_get", "_post")), (
                f"{method.upper()} {path} looks like a FastAPI default operationId: {operation_id}"
            )


def test_the_committed_schema_matches_the_running_app():
    """If this fails, run `make api` — the committed client is stale."""

    import json
    from pathlib import Path

    from app.main import app

    committed = json.loads(
        (Path(__file__).resolve().parents[2] / "openapi.json").read_text(encoding="utf-8")
    )

    assert committed == json.loads(json.dumps(app.openapi()))


def test_selection_credit_warning_includes_locked_courses(client, catalog, student):
    assert student.credit_limit is not None
    codes = list(catalog.courses)
    response = client.post("/api/v1/eligibility/check", json={"course_codes": codes})

    assert response.status_code == 200
    body = response.json()
    summary = body["credit_summary"]
    total = sum(course.credits for course in catalog.courses.values())
    assert summary["selected_credits"] == total
    assert summary["credit_limit"] == student.credit_limit
    assert summary["exceeded_by"] == total - student.credit_limit
    assert summary["limit_exceeded"]
    assert summary["complete"]
    assert summary["reasons"][0]["code"] == "credit_limit_exceeded"
    assert any(not result["eligible"] for result in body["results"])


def test_selection_credit_summary_reports_unknown_codes(client, catalog):
    response = client.post(
        "/api/v1/eligibility/check",
        json={"course_codes": ["INF271", "UNKNOWN"]},
    )

    assert response.status_code == 200
    body = response.json()
    summary = body["credit_summary"]
    assert summary["selected_credits"] == catalog.course("INF271").credits
    assert summary["unknown_course_codes"] == ["UNKNOWN"]
    assert not summary["complete"]
    assert not summary["limit_exceeded"]
    assert summary["reasons"][0]["code"] == "unknown_course"
    assert len(body["results"]) == 2
    assert body["results"][1]["reasons"][0]["code"] == "unknown_course"


def test_selection_credit_summary_is_exactly_at_limit_then_updates_after_removal(client):
    codes = ["INF271", "INF351", "MAT271", "INF372"]
    at_limit = client.post("/api/v1/eligibility/check", json={"course_codes": codes}).json()
    removed = client.post("/api/v1/eligibility/check", json={"course_codes": codes[:-1]}).json()

    assert at_limit["credit_summary"]["selected_credits"] == 21
    assert not at_limit["credit_summary"]["limit_exceeded"]
    assert at_limit["credit_summary"]["reasons"] == []
    assert removed["credit_summary"]["selected_credits"] < 21
    assert not removed["credit_summary"]["limit_exceeded"]


def test_selection_credit_check_rejects_unknown_student(client):
    response = client.post(
        "/api/v1/eligibility/check",
        json={"course_codes": ["INF271"], "student_id": "unknown-student"},
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
