"""Alternative sections come from the engine, honour hard days off, and reach the model."""

from app.ai.evals.harness import extraction, says, tool_call
from app.ai.schemas.intents import Intent
from app.ai.tools.live_agent import compact_response
from app.schemas.assistant import AssistantChatResponse
from app.schemas.timetable import ConflictCheckResponse, SectionAlternativesRead

CLASH = ["INF271-01N", "INF451-01N"]


def _offered(result):
    return {
        item["section_id"]: [section["id"] for section in item["alternatives"]]
        for item in result.data["alternatives"]
    }


def test_detect_conflicts_offers_replacement_sections(registry):
    result = registry.call("detect_conflicts", section_ids=CLASH)

    assert result.data["has_conflict"] is True
    assert _offered(result) == {"INF271-01N": ["INF271-02N"], "INF451-01N": []}


def test_a_required_free_day_removes_a_replacement(fake_model, assistant):
    fake_model.script(
        extraction(
            Intent.DETECT_CONFLICTS,
            section_ids=CLASH,
            preferences={"required_free_days": ["tuesday"]},
        ),
        tool_call("detect_conflicts", section_ids=CLASH),
        says("INF271-01N and INF451-01N overlap, and no replacement fits."),
    )

    turn = assistant.ask("Do INF271-01N and INF451-01N clash? I need Tuesdays off.")

    assert _offered(turn.tool_results[0])["INF271-01N"] == []


def test_naming_an_engine_alternative_is_grounded(fake_model, assistant):
    fake_model.script(
        extraction(Intent.DETECT_CONFLICTS, section_ids=CLASH),
        tool_call("detect_conflicts", section_ids=CLASH),
        says("They overlap on Monday. Switch INF271-01N to INF271-02N on Tuesday."),
    )

    turn = assistant.ask("Do INF271-01N and INF451-01N clash?")

    assert turn.grounding.grounded, turn.grounding.describe()
    assert "INF271-02N" in turn.text


def test_an_invented_alternative_is_rejected(fake_model, assistant):
    fake_model.script(
        extraction(Intent.DETECT_CONFLICTS, section_ids=CLASH),
        tool_call("detect_conflicts", section_ids=CLASH),
        says("Switch INF451-01N to INF451-03N instead."),
    )

    turn = assistant.ask("Do INF271-01N and INF451-01N clash?")

    assert "INF451-03N" in turn.grounding.ungrounded_sections


def test_the_live_agent_projection_carries_alternatives_to_the_model():
    response = AssistantChatResponse(
        intent="check_draft",
        status="ok",
        reply="",
        conflicts=ConflictCheckResponse(
            has_conflict=True,
            alternatives=[
                SectionAlternativesRead(
                    section_id="INF271-01N",
                    course_code="INF271",
                    kind="N",
                    unverified_section_ids=["INF271-03N"],
                )
            ],
        ),
    )

    compact = compact_response(response)

    assert compact["alternatives"] == [
        {
            "section_id": "INF271-01N",
            "alternative_section_ids": [],
            "alternative_count": 0,
            "unverified_count": 1,
        }
    ]
