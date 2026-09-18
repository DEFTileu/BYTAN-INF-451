"""Evals 3, 5, 6, 7 — the assistant states nothing a tool did not return."""

from __future__ import annotations

from app.ai.evals.harness import extraction, says, tool_call
from app.ai.orchestration.assistant import UNGROUNDED_FALLBACK
from app.ai.schemas.intents import Intent


def test_answer_grounded_in_the_tool_result_is_kept(fake_model, assistant):
    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY, course_codes=["INF451"]),
        tool_call("check_eligibility", course_code="INF451"),
        says("INF451 is locked: you have not passed INF351 yet."),
    )

    result = assistant.ask("Can I take INF 451?")

    assert result.grounding is not None
    assert result.grounding.grounded, result.grounding.describe()
    assert "INF351" in result.text


def test_course_the_tool_never_returned_is_rejected(fake_model, assistant):
    """The classic regression: a helpful model adds an example course that does not exist."""

    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY, course_codes=["INF451"]),
        tool_call("check_eligibility", course_code="INF451"),
        says("INF451 is locked. Take INF999 instead — it is usually offered in the spring."),
    )

    result = assistant.ask("Can I take INF 451?")

    assert not result.grounding.grounded
    assert "INF999" in result.grounding.ungrounded_courses
    assert result.text == UNGROUNDED_FALLBACK


def test_section_the_tool_never_returned_is_rejected(fake_model, assistant):
    fake_model.script(
        extraction(Intent.COURSE_DETAILS, course_codes=["INF351"]),
        tool_call("get_course_details", course_code="INF351"),
        says("Take INF351-09N on Monday morning."),
    )

    result = assistant.ask("Tell me about INF 351.")

    assert not result.grounding.grounded
    assert "INF351-09N" in result.grounding.ungrounded_sections
    assert result.text == UNGROUNDED_FALLBACK


def test_eligibility_claim_without_an_eligibility_tool_is_rejected(fake_model, assistant):
    """Listing courses does not license "you can take it"."""

    fake_model.script(
        extraction(Intent.LIST_COURSES),
        tool_call("get_available_courses"),
        says("You can take INF451 — it is offered this semester."),
    )

    result = assistant.ask("What is offered this semester?")

    assert result.grounding.unsupported_eligibility_claim
    assert result.text == UNGROUNDED_FALLBACK


def test_no_timetable_invented_when_the_solver_found_none(fake_model, assistant, registry):
    """When the solver finds nothing, the answer reports the blocking pair.

    It does not improvise a schedule."""

    built = registry.call("build_timetable", course_codes=["INF451", "INF271"])
    assert built.ok

    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE, course_codes=["INF451", "INF271"]),
        tool_call("build_timetable", course_codes=["INF451", "INF271"]),
        says("Here is a schedule: Monday 10:00 INF999 lecture, Tuesday 14:00 INF888 practice."),
    )

    result = assistant.ask("Build me a timetable for INF 451 and INF 271.")

    assert not result.grounding.grounded
    assert result.text == UNGROUNDED_FALLBACK


def test_grounded_timetable_answer_survives(fake_model, assistant):
    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE, course_codes=["INF351", "INF372"]),
        tool_call("build_timetable", course_codes=["INF351", "INF372"]),
        says("Two options. The first uses INF351-01N and INF372-01N."),
    )

    result = assistant.ask("Build me a timetable for INF 351 and INF 372.")

    assert result.grounding.grounded, result.grounding.describe()
    assert "INF351-01N" in result.text
