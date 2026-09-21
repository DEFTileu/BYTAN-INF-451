"""Tool contracts. Every tool must be safe to hand to a model."""

from __future__ import annotations

import json

import pytest

from app.ai.schemas.tools import ToolStatus
from app.ai.tools.registry import TOOL_SPECS, ToolRegistry


@pytest.fixture(scope="module")
def registry() -> ToolRegistry:
    return ToolRegistry()


def test_every_spec_has_a_handler(registry):
    """A tool the model is told about but cannot call is a silent dead end."""

    for spec in TOOL_SPECS:
        assert spec.name in registry.names, f"{spec.name} is described but not implemented"


def test_every_spec_is_documented():
    for spec in TOOL_SPECS:
        assert len(spec.description) > 30, f"{spec.name} description is too thin for a model"
        assert spec.parameters or spec.name == "recommend_courses"


def test_there_is_no_tool_that_registers_a_student(registry):
    """BYTAN produces a plan; the student registers in the SDU portal themselves.
    The capability must not exist at all — a tool nobody calls is still a tool a model can find."""

    forbidden = {"register", "submit_registration", "enroll", "enrol"}

    assert not forbidden & set(registry.names)


@pytest.mark.parametrize("name", [spec.name for spec in TOOL_SPECS])
def test_wrong_arguments_produce_a_validation_error_not_an_exception(registry, name):
    result = registry.call(name, definitely_not_a_real_argument=1)

    assert result.status in {ToolStatus.OK, ToolStatus.VALIDATION_ERROR}
    if result.status is ToolStatus.VALIDATION_ERROR:
        assert result.data is None


def test_results_are_json_serialisable(registry):
    """Tool output goes into a model call, so it must survive JSON — a stray `time` or dataclass
    would blow up at the worst possible moment."""

    for call in (
        ("get_available_courses", {}),
        ("get_course_details", {"course_code": "INF351"}),
        ("check_eligibility", {"course_code": "INF451"}),
        ("recommend_courses", {"limit": 3}),
        ("build_timetable", {"course_codes": ["INF351", "INF372"]}),
    ):
        name, arguments = call
        result = registry.call(name, **arguments)
        assert result.ok, f"{name}: {result.message}"
        json.dumps(result.model_dump(mode="json"))


def test_tool_output_carries_no_identifying_data(registry):
    """Prompts, tool arguments and traces must never carry a real student identity."""

    payload = json.dumps(registry.call("recommend_courses", limit=10).model_dump(mode="json"))

    for forbidden in ("password", "cookie", "session", "token", "@"):
        assert forbidden not in payload.lower()


def test_explain_locked_course_names_the_missing_prerequisite(registry):
    result = registry.call("explain_locked_course", course_code="INF451")

    assert result.ok
    assert result.data["locked"] is True
    assert result.data["missing_prerequisites"] == ["INF351"]
    assert result.data["reasons"]


def test_explain_locked_course_on_an_open_course_says_it_is_not_locked(registry):
    result = registry.call("explain_locked_course", course_code="INF351")

    assert result.ok
    assert result.data["locked"] is False
