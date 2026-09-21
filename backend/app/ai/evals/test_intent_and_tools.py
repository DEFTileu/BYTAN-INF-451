"""Eval 1 — the assistant routes a question to the right tool."""

from __future__ import annotations

import pytest

from app.ai.evals.harness import extraction, says, tool_call
from app.ai.schemas.intents import Intent


def test_can_i_take_this_goes_to_eligibility(fake_model, assistant):
    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY, course_codes=["INF451"]),
        tool_call("check_eligibility", course_code="INF451"),
        says("INF451 is locked: you have not passed INF351."),
    )

    result = assistant.ask("Can I take INF 451 this semester?")

    assert result.intent is Intent.CHECK_ELIGIBILITY
    assert result.tools_called == ["check_eligibility"]


def test_why_is_it_locked_goes_to_the_explaining_tool(fake_model, assistant):
    fake_model.script(
        extraction(Intent.EXPLAIN_LOCKED_COURSE, course_codes=["INF451"]),
        tool_call("explain_locked_course", course_code="INF451"),
        says("INF451 needs INF351, which you have not passed yet."),
    )

    result = assistant.ask("Why can't I register for INF 451?")

    assert result.tools_called == ["explain_locked_course"]


def test_what_should_i_take_goes_to_recommendations(fake_model, assistant):
    fake_model.script(
        extraction(Intent.RECOMMEND_COURSES),
        tool_call("recommend_courses", limit=3),
        says("INF271 first - it is in your study plan and you need to retake it."),
    )

    result = assistant.ask("What should I take this semester?")

    assert result.tools_called == ["recommend_courses"]


def test_unsupported_request_is_refused_not_approximated(fake_model, assistant):
    fake_model.script(extraction(Intent.UNSUPPORTED))

    result = assistant.ask("Register me for everything and pay the tuition.")

    assert result.intent is Intent.UNSUPPORTED
    assert result.tools_called == []
    # It must say what it can do rather than reach for the nearest-looking tool.
    assert "eligibility" in result.text.lower()


@pytest.mark.parametrize(
    ("intent", "tool"),
    [
        (Intent.LIST_COURSES, "get_available_courses"),
        (Intent.COURSE_DETAILS, "get_course_details"),
        (Intent.DETECT_CONFLICTS, "detect_conflicts"),
    ],
)
def test_tool_names_exist_in_the_registry(intent, tool, registry):
    """A prompt that names a tool we do not have is a silent dead end."""

    assert tool in registry.names
