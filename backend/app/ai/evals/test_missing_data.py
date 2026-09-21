"""Eval 4 — a tool that cannot answer produces an honest answer, never an estimate."""

from __future__ import annotations

from app.ai.evals.harness import extraction, tool_call
from app.ai.schemas.intents import Intent
from app.ai.schemas.tools import ToolStatus


def test_unknown_course_detail_is_reported_not_guessed(fake_model, assistant):
    fake_model.script(
        extraction(Intent.COURSE_DETAILS, course_codes=["INF999"]),
        tool_call("get_course_details", course_code="INF999"),
    )

    result = assistant.ask("Tell me about INF 999.")

    assert result.tool_results[-1].status is ToolStatus.INSUFFICIENT_DATA
    assert "don't have" in result.text.lower()
    assert not result.claims_eligibility()


def test_bad_arguments_ask_for_the_missing_value(fake_model, assistant):
    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE),
        tool_call("build_timetable", course_codes=[]),
    )

    result = assistant.ask("Build me a timetable.")

    assert result.tool_results[-1].status is ToolStatus.VALIDATION_ERROR
    assert "more specific" in result.text.lower()


def test_bad_preference_value_is_a_validation_error(registry):
    result = registry.call(
        "build_timetable", course_codes=["INF351"], preferred_free_days=["someday"]
    )

    assert result.status is ToolStatus.VALIDATION_ERROR
    assert result.data is None


def test_a_failing_tool_never_returns_fabricated_data(registry):
    """Every non-ok status must carry no data at all — there is nothing to be tempted by."""

    for result in (
        registry.call("get_course_details", course_code="NOPE404"),
        registry.call("detect_conflicts", section_ids=[]),
        registry.call("does_not_exist"),
    ):
        assert result.status is not ToolStatus.OK
        assert result.data is None
        assert result.message
