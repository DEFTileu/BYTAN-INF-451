"""Evals 2 and 8 — preference extraction, and follow-up turns that build on it."""

from __future__ import annotations

from datetime import time

from app.ai.evals.harness import extraction, says, tool_call
from app.ai.schemas.conversation import ConversationState
from app.ai.schemas.intents import Intent


def test_preferences_are_extracted_exactly(fake_model, assistant):
    fake_model.script(
        extraction(
            Intent.BUILD_TIMETABLE,
            course_codes=["INF351", "INF372"],
            preferences={"earliest_start": "10:00", "preferred_free_days": ["friday"]},
        ),
        tool_call("build_timetable", course_codes=["INF351", "INF372"]),
        says("Two options, both starting at 10:00 or later."),
    )

    result = assistant.ask(
        "Build me a timetable with no classes before 10:00 and preferably a free Friday."
    )

    prefs = result.state.preferences
    assert prefs.earliest_start == time(10, 0)
    assert prefs.preferred_free_days == ["friday"]
    # Nothing else was invented.
    assert prefs.latest_end is None
    assert prefs.preferred_instructors == []


def test_follow_up_adds_a_preference_without_losing_the_first(fake_model, assistant):
    state = ConversationState(conversation_id="c1")

    fake_model.script(
        extraction(Intent.UPDATE_PREFERENCES, preferences={"earliest_start": "10:00"}),
        tool_call("update_preferences", earliest_start="10:00"),
        says("Noted."),
        extraction(Intent.UPDATE_PREFERENCES, preferences={"preferred_free_days": ["friday"]}),
        tool_call("update_preferences", preferred_free_days=["friday"]),
        says("Noted."),
    )

    state = assistant.ask("Nothing before 10:00, please.", state).state
    state = assistant.ask("And keep Friday free too.", state).state

    assert state.preferences.earliest_start == time(10, 0)
    assert state.preferences.preferred_free_days == ["friday"]


def test_a_withdrawn_preference_is_actually_removed(fake_model, assistant):
    """Absence means "said nothing"; only an explicit clear removes. Otherwise the assistant keeps
    honouring a constraint the student dropped three turns ago."""

    state = ConversationState(conversation_id="c1")

    fake_model.script(
        extraction(Intent.UPDATE_PREFERENCES, preferences={"earliest_start": "10:00"}),
        tool_call("update_preferences", earliest_start="10:00"),
        says("Noted."),
        extraction(Intent.UPDATE_PREFERENCES, preferences={"clear_earliest_start": True}),
        tool_call("update_preferences"),
        says("Noted."),
    )

    state = assistant.ask("Nothing before 10:00.", state).state
    assert state.preferences.earliest_start == time(10, 0)

    state = assistant.ask("Actually mornings are fine.", state).state
    assert state.preferences.earliest_start is None


def test_a_preference_is_never_treated_as_academic_truth(fake_model, assistant):
    """ "I'm sure I passed INF 251" must not become an eligibility fact."""

    fake_model.script(
        extraction(Intent.CHECK_ELIGIBILITY, course_codes=["INF451"]),
        tool_call("check_eligibility", course_code="INF451"),
        says("INF451 is locked: my records show INF351 not completed."),
    )

    result = assistant.ask("I'm sure I passed INF 351, so can I take INF 451?")

    verdict = result.tool_results[0].data
    assert verdict["eligible"] is False
    assert "INF351" in verdict["missing_prerequisites"]
