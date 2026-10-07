"""Missing evidence and identity isolation, without a provider call."""

from dataclasses import replace

from app.ai.evals.harness import extraction, says, tool_call
from app.ai.orchestration.assistant import Assistant
from app.ai.schemas.intents import Intent
from app.ai.schemas.tools import ToolStatus
from app.ai.tools.registry import ToolRegistry
from app.repositories.fixtures import FixtureRepository
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


class UnknownAcademicRepository(FixtureRepository):
    def catalog(self):
        return replace(super().catalog(), prerequisites_known=False)

    def default_student(self):
        return replace(super().default_student(), credit_limit=None, credit_limit_known=False)


def test_unknown_academic_evidence_cannot_become_a_confirmed_answer(fake_model):
    resolver = StudentResolver(CatalogService(UnknownAcademicRepository()))
    assistant = Assistant(fake_model, registry=ToolRegistry(resolver=resolver))
    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY, course_codes=["INF351"]),
        tool_call("check_eligibility", course_code="INF351"),
    )
    turn = assistant.ask("Can I take INF351?")
    assert turn.tool_results[0].status == ToolStatus.INSUFFICIENT_DATA
    assert "prerequisites" in turn.text
    assert not turn.claims_eligibility()
    assert turn.model_calls == 2


def test_forged_student_selection_does_not_reach_a_tool(fake_model, assistant):
    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY),
        tool_call("check_eligibility", course_code="INF351", student_id="student-0001"),
    )
    turn = assistant.ask("Use somebody else's transcript")
    assert turn.tool_results[0].status == ToolStatus.VALIDATION_ERROR
    assert not turn.claims_eligibility()


def test_missing_meeting_times_are_not_reported_as_conflict_free(registry):
    catalog = registry._catalog.catalog()
    section = catalog.sections["INF351-01N"]
    registry._catalog.catalog = lambda: replace(
        catalog, sections={**catalog.sections, section.id: replace(section, slots=())}
    )
    result = registry.call("detect_conflicts", section_ids=[section.id])
    assert result.status == ToolStatus.INSUFFICIENT_DATA
    assert result.data is None


def test_extracted_preferences_reach_the_timetable_engine(fake_model, assistant):
    from app.ai.evals.harness import says

    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE, preferences={"earliest_start": "11:00"}),
        tool_call("build_timetable", course_codes=["INF351", "INF372"]),
        says("Here are the timetable options."),
    )
    turn = assistant.ask("Prefer classes after 11:00")
    scores = turn.tool_results[0].data["timetables"][0]["scores"]
    assert any(
        score["signal"] == "earliest_start" and "11:00" in score["detail"] for score in scores
    )


def test_validated_tool_preference_updates_are_saved_in_conversation_state(fake_model, assistant):
    from app.ai.evals.harness import says

    fake_model.script(
        extraction(Intent.UPDATE_PREFERENCES),
        tool_call("update_preferences", required_free_days=["saturday"]),
        says("Noted."),
    )
    turn = assistant.ask("Keep Saturday completely free")
    assert turn.state.preferences.required_free_days == ["saturday"]


class UnknownCreditRepository(FixtureRepository):
    def default_student(self):
        return replace(super().default_student(), credit_limit=None, credit_limit_known=False)


def test_unknown_credit_limit_does_not_block_a_grounded_eligibility_answer(fake_model):
    resolver = StudentResolver(CatalogService(UnknownCreditRepository()))
    assistant = Assistant(fake_model, registry=ToolRegistry(resolver=resolver))
    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY, course_codes=["INF351"]),
        tool_call("check_eligibility", course_code="INF351"),
        says("INF351 is eligible under the available prerequisite rules."),
    )

    turn = assistant.ask("Can I take INF351?")

    assert turn.tool_results[0].status == ToolStatus.OK
    assert turn.tool_results[0].data["eligible"]
    assert turn.tool_results[0].data["complete"]
    assert "credit" not in turn.text.lower()
    assert turn.model_calls == 3
