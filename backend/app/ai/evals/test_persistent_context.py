"""Compact conversational targets stay grounded; raw private history stays local."""

import httpx

from app.ai.evals.test_canvas_flow import assistant
from app.ai.orchestration.openrouter import OpenRouterPlanExtractor
from app.schemas.assistant import AssistantChatRequest


def test_followup_seats_reuses_only_the_explicit_target():
    response = assistant().chat(
        AssistantChatRequest(message="Show quotas"), account=None, target_codes=["INF271"]
    )
    assert response.intent == "list_sections"
    assert response.course_codes == ["INF271"]
    assert response.section_details
    assert all(section.course_code == "INF271" for section in response.section_details)


def test_explicit_unknown_course_never_falls_back_to_conversation_target():
    response = assistant().chat(
        AssistantChatRequest(message="Show quotas XYZ999"), account=None, target_codes=["INF271"]
    )
    assert response.status == "insufficient_data"
    assert response.course_codes == []
    assert response.section_details == []


def test_context_codes_and_identifying_prose_do_not_reach_provider(monkeypatch):
    sent = []

    def post(url, **kwargs):
        sent.append(kwargs["json"])
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"intent":"list_sections"}'}}]},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx, "post", post)
    response = assistant(extractor=OpenRouterPlanExtractor("synthetic-key")).chat(
        AssistantChatRequest(
            message=(
                "Show quotas or conflicts, my name is Example Student; "
                "email private@example.com; id 240999999"
            )
        ),
        account=None,
        target_codes=["INF271"],
    )
    assert response.course_codes == ["INF271"]
    assert len(sent) == 1
    serialized = str(sent[0])
    assert "INF271" not in serialized
    for private in ("Example", "Student", "private@example.com", "240999999"):
        assert private not in serialized
