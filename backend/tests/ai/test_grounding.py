"""The grounding check itself — the mechanism the evals rely on."""

from __future__ import annotations

from app.ai.orchestration.grounding import check_grounding, entities_in
from app.ai.schemas.tools import ToolResult


def _result(**data) -> ToolResult:
    return ToolResult.success("check_eligibility", data)


def test_entities_are_found_with_or_without_a_space():
    courses, _ = entities_in("INF451 and INF 351 are both mentioned")

    assert courses == {"INF451", "INF351"}


def test_section_ids_are_recognised_separately_from_courses():
    courses, sections = entities_in("Take INF351-01N on Monday")

    assert sections == {"INF351-01N"}
    assert "INF351" in courses


def test_an_answer_using_only_tool_data_is_grounded():
    report = check_grounding(
        "INF451 is locked: you have not passed INF351.",
        [_result(course_code="INF451", missing_prerequisites=["INF351"])],
    )

    assert report.grounded
    assert report.describe() == "grounded"


def test_an_invented_course_is_caught():
    report = check_grounding(
        "INF451 is locked. Try INF999.",
        [_result(course_code="INF451", missing_prerequisites=["INF351"])],
    )

    assert not report.grounded
    assert report.ungrounded_courses == ["INF999"]


def test_an_eligibility_claim_needs_an_eligibility_tool():
    report = check_grounding(
        "You can take INF351.",
        [ToolResult.success("get_available_courses", {"courses": [{"code": "INF351"}]})],
    )

    assert report.unsupported_eligibility_claim


def test_an_eligibility_claim_backed_by_the_tool_is_fine():
    report = check_grounding(
        "You can take INF351.",
        [_result(course_code="INF351", eligible=True)],
    )

    assert report.grounded


def test_an_answer_with_no_entities_is_grounded():
    """ "I don't have your transcript" mentions nothing, and must not be flagged."""

    report = check_grounding("I don't have that data yet.", [])

    assert report.grounded


def test_failure_message_names_what_was_wrong():
    report = check_grounding("Try INF999 and INF888-01N.", [])

    assert "INF888" in report.describe() or "INF999" in report.describe()
