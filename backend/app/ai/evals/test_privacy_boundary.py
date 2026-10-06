"""Offline privacy evals for assistant intent extraction."""

from app.ai.orchestration.openrouter import safe_request_text
from app.services.assistant import AssistantService


def test_provider_context_contains_intent_words_but_no_course_identifiers():
    request = "Can I take INF451? Transcript: INF300 grade A, INF301 grade B"

    context = safe_request_text(request)

    assert context == "can i take"
    assert "INF451" not in context
    assert "INF300" not in context
    assert "INF301" not in context


def test_request_course_target_is_parsed_locally_before_transcript_tail():
    request = "Can I take INF451? Transcript: INF300 grade A, INF301 grade B"

    assert AssistantService._course_codes(request) == ["INF451"]
