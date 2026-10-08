"""Provider protocol regression cases adapted from the original local implementation."""

import json

import httpx
import pytest
from pydantic import ValidationError

from app.ai.orchestration.openrouter import OpenRouterPlanExtractor
from app.ai.schemas.assistant_plan import AssistantPlan


def test_structured_request_is_strict_bounded_and_sanitized(monkeypatch):
    seen = {}

    def respond(url, *, headers, json, timeout):
        seen.update(json)
        assert timeout == 15.0
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={"choices": [{"message": {"content": '{"intent":"check_eligibility"}'}}]},
        )

    monkeypatch.setattr("app.ai.orchestration.openrouter.httpx.post", respond)
    plan = OpenRouterPlanExtractor("synthetic-key").extract(
        "Synthetic Person, test@example.org, token=synthetic-secret: can I take INF451?"
    )

    assert plan.intent == "check_eligibility"
    assert seen["model"] == "deepseek/deepseek-v4.1-flash"
    assert seen["max_tokens"] <= 512
    assert seen["reasoning"] == {"enabled": False}
    assert seen["provider"] == {"require_parameters": True}
    schema = seen["response_format"]["json_schema"]
    assert schema["strict"] is True
    assert schema["schema"]["additionalProperties"] is False
    assert set(schema["schema"]["required"]) == set(schema["schema"]["properties"])
    context = json.dumps(seen["messages"])
    for private in ("Synthetic Person", "test@example.org", "synthetic-secret", "INF451"):
        assert private not in context


@pytest.mark.parametrize("failure", ["http", "empty_choices", "academic_claim"])
def test_provider_and_schema_failures_are_sanitized(monkeypatch, failure):
    def respond(url, **kwargs):
        request = httpx.Request("POST", url)
        if failure == "http":
            return httpx.Response(401, request=request, text="provider echoed synthetic-secret")
        content = '{"intent":"check_eligibility","eligible":true}'
        choices = [] if failure == "empty_choices" else [{"message": {"content": content}}]
        return httpx.Response(200, request=request, json={"choices": choices})

    monkeypatch.setattr("app.ai.orchestration.openrouter.httpx.post", respond)
    with pytest.raises(RuntimeError) as caught:
        OpenRouterPlanExtractor("synthetic-secret").extract("Check INF451")
    assert "synthetic-secret" not in str(caught.value)
    assert "provider echoed" not in str(caught.value)


def test_plan_rejects_academic_claim_fields():
    with pytest.raises(ValidationError):
        AssistantPlan.model_validate({"intent": "check_eligibility", "eligible": True})
