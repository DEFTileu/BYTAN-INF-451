import pytest

from app.ai.orchestration.openrouter import safe_request_text
from app.services.assistant import AssistantService


@pytest.mark.parametrize(
    "message", ["Show free seats INF451", "Покажи квоты INF451", "Бос орын INF451"]
)
def test_seat_requests_route_to_sections_without_sending_identifiers(message):
    assert AssistantService._offline_plan(message).intent == "list_sections"
    sanitized = safe_request_text(message)
    assert sanitized
    assert "INF451" not in sanitized


def test_kazakh_seat_vocabulary_survives_privacy_filter_as_unambiguous_intent():
    assert safe_request_text("Бос орын INF451") == "free seats"
    assert safe_request_text("Покажи квоты INF451") == "show quotas"
