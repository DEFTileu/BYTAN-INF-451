"""The model-free API binds algorithms to the session and never accepts identity overrides."""

from __future__ import annotations

import json
from dataclasses import replace

import pytest

from app.api.dependencies.data_source import get_data_repository
from app.core.errors import DataUnavailableError
from app.main import app
from app.repositories.fixtures import FixtureRepository
from tests.accounts import create_account_for_client

CONTEXT = "/api/v1/registration/context"
TOOLS = "/api/v1/registration/tools"


def call(client, tool_name, **arguments):
    response = client.post(TOOLS, json={"name": tool_name, "arguments": arguments})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize(
    "name,arguments",
    [
        ("get_student_context", {}),
        ("get_available_courses", {}),
        ("get_course_details", {"course_code": "INF351"}),
        ("get_prerequisites", {"course_code": "INF451"}),
        ("check_eligibility", {"course_code": "INF351"}),
        ("check_selection", {"course_codes": ["INF351", "INF372"]}),
        ("explain_locked_course", {"course_code": "INF451"}),
        ("get_recommendation_candidates", {}),
        ("recommend_courses", {"limit": 3}),
        ("detect_conflicts", {"section_ids": ["INF351-01N", "INF372-01N"]}),
        ("build_timetable", {"course_codes": ["INF351", "INF372"]}),
        ("update_preferences", {"earliest_start": "10:00"}),
    ],
)
def test_every_deterministic_tool_is_usable_through_the_http_api(client, name, arguments):
    result = call(client, name, **arguments)
    assert result["status"] == "ok", result
    assert result["data"] is not None


def test_offline_context_and_tools_use_the_same_student(client):
    context = client.get(CONTEXT).json()
    profile = client.get("/api/v1/profile").json()
    assert context["source"] == "fixture"
    assert context["student"]["program"] == profile["program"]
    assert context["student"]["passed_codes"] == sorted(
        c["code"] for c in profile["completed"] if c["passed"]
    )
    assert context["missing_data"] == []
    assert call(client, "get_student_context")["data"] == context
    catalog = client.get("/api/v1/courses").json()
    offered = {course["code"] for course in catalog["items"] if course["sections"]}
    assert {course["code"] for course in context["offered_courses"]} == offered
    assert {
        course["code"] for course in call(client, "get_available_courses")["data"]["courses"]
    } == offered


def test_saved_student_and_preferences_reach_tools(client):
    create_account_for_client(client, "foundation.owner@sdu.edu.kz", "correct-horse")
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "foundation.owner@sdu.edu.kz", "password": "correct-horse"},
        ).status_code
        == 200
    )
    assert (
        client.put(
            "/api/v1/account/studies", json={"program": "Mathematics", "year": 1}
        ).status_code
        == 200
    )
    context = client.get(CONTEXT).json()
    assert context["source"] == "stored"
    assert context["student"]["passed_codes"] == []
    assert call(client, "check_eligibility", course_code="INF251")["data"][
        "missing_prerequisites"
    ] == ["INF151"]
    assert (
        client.put(
            "/api/v1/account/preferences",
            json={"earliest_start": "11:00", "preferred_free_days": ["friday"]},
        ).status_code
        == 200
    )
    assert client.get(CONTEXT).json()["preferences"]["earliest_start"] == "11:00:00"
    build = call(client, "build_timetable", course_codes=["INF351", "INF372"])
    assert build["status"] == "ok"
    assert any(
        score["signal"] == "earliest_start" for score in build["data"]["timetables"][0]["scores"]
    )
    for private in (
        "foundation.owner",
        "@",
        "password",
        "student_id",
        "account_id",
        "token",
        "cookie",
        "grade",
    ):
        assert private not in json.dumps(context)
    client.post("/api/v1/auth/logout")
    assert client.get(CONTEXT).json()["source"] == "fixture"
    assert (
        call(client, "check_eligibility", course_code="INF251")["data"]["missing_prerequisites"]
        == []
    )


@pytest.mark.parametrize(
    "name", ["get_student_context", "check_eligibility", "recommend_courses", "build_timetable"]
)
def test_tool_arguments_cannot_select_another_student(client, name):
    result = call(client, name, student_id="student-0001", course_code="INF251")
    assert result["status"] == "validation_error"
    assert result["data"] is None
    assert "student-0001" not in json.dumps(result)


@pytest.mark.parametrize(
    "name,arguments",
    [
        ("recommend_courses", {"limit": -1}),
        ("build_timetable", {"course_codes": ["INF351"], "preferred_free_days": ["someday"]}),
        ("build_timetable", {"course_codes": ["INF351", "INF351"]}),
        ("get_student_context", {"name": "recommend_courses"}),
        ("update_preferences", {"preferred_free_days": ["someday"]}),
    ],
)
def test_bad_arguments_return_four_way_validation_results(client, name, arguments):
    result = call(client, name, **arguments)
    assert result["status"] == "validation_error"
    assert result["data"] is None


def test_tools_publish_real_json_schemas(client):
    specs = client.get(TOOLS).json()
    spec = next(spec for spec in specs if spec["name"] == "check_eligibility")
    assert spec["parameters"]["type"] == "object"
    assert spec["parameters"]["additionalProperties"] is False
    assert "student_id" not in spec["parameters"]["properties"]
    assert spec["result_schema"]["properties"]["complete"]["type"] == "boolean"


class UnknownAcademicRepository(FixtureRepository):
    def catalog(self):
        return replace(super().catalog(), prerequisites_known=False)

    def default_student(self):
        return replace(super().default_student(), credit_limit=None, credit_limit_known=False)


def test_recommendations_report_missing_prerequisite_data_instead_of_a_silent_empty_list(client):
    app.dependency_overrides[get_data_repository] = lambda: UnknownAcademicRepository()
    try:
        body = client.get("/api/v1/recommendations").json()
    finally:
        app.dependency_overrides.pop(get_data_repository, None)

    assert body["items"] == []
    assert body["complete"] is False
    assert [gap["field"] for gap in body["missing_data"]] == ["prerequisites"]
    assert body["credit_budget"] == {"applied": False, "remaining_credits": None}


def test_unknown_inputs_remain_unknown_across_tools(client):
    app.dependency_overrides[get_data_repository] = lambda: UnknownAcademicRepository()
    try:
        context = client.get(CONTEXT).json()
        assert {gap["field"] for gap in context["missing_data"]} == {
            "prerequisites",
        }
        detail = call(client, "get_course_details", course_code="INF351")["data"]
        assert detail["prerequisites_known"] is False
        assert detail["requires"] is None
        for name, arguments in (
            ("get_prerequisites", {"course_code": "INF351"}),
            ("check_eligibility", {"course_code": "INF351"}),
            ("explain_locked_course", {"course_code": "INF351"}),
            ("get_recommendation_candidates", {}),
            ("recommend_courses", {}),
        ):
            result = call(client, name, **arguments)
            assert result["status"] == "insufficient_data"
            assert result["data"] is None
        passed = context["student"]["passed_codes"][0]
        assert call(client, "check_eligibility", course_code=passed)["data"]["eligible"] is False
        assert (
            call(client, "build_timetable", course_codes=["INF351", "INF372"])["data"]["found"]
            is True
        )
    finally:
        app.dependency_overrides.pop(get_data_repository, None)


class CreditMetadataRepository(FixtureRepository):
    def __init__(self, credit_limit, credit_limit_known):
        super().__init__()
        self.credit_limit = credit_limit
        self.credit_limit_known = credit_limit_known

    def default_student(self):
        return replace(
            super().default_student(),
            credit_limit=self.credit_limit,
            credit_limit_known=self.credit_limit_known,
        )


@pytest.mark.parametrize("credit_limit,known", [(0, True), (1, True), (None, False)])
def test_credit_metadata_does_not_block_tools_or_api(client, credit_limit, known):
    expected = client.get("/api/v1/recommendations").json()
    repository = CreditMetadataRepository(credit_limit, known)
    app.dependency_overrides[get_data_repository] = lambda: repository
    try:
        context = client.get(CONTEXT).json()
        assert "credit_limit" not in context["student"]
        assert "credit_limit_known" not in context["student"]
        assert "credit_limit" not in {gap["field"] for gap in context["missing_data"]}
        verdict = call(client, "check_eligibility", course_code="INF351")
        assert verdict["status"] == "ok"
        assert verdict["data"]["eligible"] and verdict["data"]["complete"]
        selection = call(client, "check_selection", course_codes=["INF351", "INF372"])
        assert selection["status"] == "ok"
        assert all(item["eligible"] and item["complete"] for item in selection["data"]["results"])
        # The model tools stay credit-free (PR 79); only the REST selection check carries the
        # advisory summary, and it never changes a verdict.
        assert "credit_summary" not in selection["data"]
        assert "credit_limit_exceeded" not in str(selection["data"])
        rest = client.post("/api/v1/eligibility/check", json={"course_codes": ["INF351", "INF372"]})
        assert rest.status_code == 200
        assert all(item["eligible"] and item["complete"] for item in rest.json()["results"])
        summary = rest.json()["credit_summary"]
        assert summary["limit_known"] is known
        assert summary["credit_limit"] == credit_limit
        assert summary["limit_exceeded"] is bool(
            known and summary["selected_credits"] > credit_limit
        )
        if not known:
            assert [r["code"] for r in summary["reasons"]] == ["data_unavailable"]
        assert (
            call(client, "explain_locked_course", course_code="INF351")["data"]["locked"] is False
        )
        assert call(client, "get_recommendation_candidates")["data"]["candidates"]
        assert call(client, "recommend_courses")["data"]["recommendations"]
        assert client.get("/api/v1/recommendations").json() == expected
        # An explicit budget only reorders: the same courses come back whatever it is.
        for budget in (0, 1, 10000):
            response = client.get("/api/v1/recommendations", params={"remaining_credits": budget})
            assert response.status_code == 200
            body = response.json()
            assert body["credit_budget"] == {"applied": True, "remaining_credits": budget}
            assert {i["course_code"] for i in body["items"]} == {
                i["course_code"] for i in expected["items"]
            }
        assert call(client, "check_eligibility", course_code="INF451")["data"]["eligible"] is False
    finally:
        app.dependency_overrides.pop(get_data_repository, None)


class BrokenRepository(FixtureRepository):
    def catalog(self):
        raise DataUnavailableError("The SDU catalog is unavailable.")


def test_a_failed_source_never_falls_back_to_demo_in_tools(client):
    app.dependency_overrides[get_data_repository] = lambda: BrokenRepository()
    try:
        result = call(client, "get_available_courses")
        assert result["status"] == "insufficient_data"
        assert result["data"] is None
    finally:
        app.dependency_overrides.pop(get_data_repository, None)


def test_runtime_failure_returns_a_safe_system_result():
    from app.ai.tools.registry import ToolRegistry

    registry = ToolRegistry()

    def fail(**kwargs):
        raise RuntimeError("secret credential that must never appear in output")

    registry._handlers["get_available_courses"] = fail
    result = registry.call("get_available_courses")
    assert result.status.value == "system_error"
    assert result.data is None
    assert "secret credential" not in result.model_dump_json()


def test_explicit_null_clears_a_saved_time_preference(client):
    from datetime import time

    from app.ai.tools.registry import ToolRegistry
    from app.domain.models import Preferences

    registry = ToolRegistry(preferences=Preferences(earliest_start=time(11, 0)))
    result = registry.call(
        "build_timetable", course_codes=["INF351", "INF372"], earliest_start=None
    )
    assert result.ok
    assert all(
        score["signal"] != "earliest_start" for score in result.data["timetables"][0]["scores"]
    )
