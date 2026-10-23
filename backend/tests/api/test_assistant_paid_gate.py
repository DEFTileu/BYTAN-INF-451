"""Anonymous callers never reach the paid model; signed-in ones are rate, concurrency and budget limited."""

import json
import threading
from types import SimpleNamespace

import pytest

from app.ai.schemas.assistant_plan import AssistantPlan
from app.api.dependencies import services
from app.core.errors import AssistantRateLimitedError
from app.main import app
from app.services.llm_usage import LlmUsageGuard, get_llm_usage_guard
from tests.api.test_assistant_drafts import login

CHAT = "/api/v1/assistant/chat"
STREAM = "/api/v1/assistant/chat/stream"
BODY = {"message": "Is INF 251 available for me?"}


class SpyExtractor:
    calls = 0

    def __init__(self, *args, **kwargs):
        pass

    def extract(self, message):
        type(self).calls += 1
        return AssistantPlan(intent="unsupported")


class SpyProvider:
    name = "spy"

    def __init__(self, *args, **kwargs):
        pass


@pytest.fixture
def paid(monkeypatch):
    SpyExtractor.calls = 0
    settings = SimpleNamespace(
        bytan_llm_provider="openrouter", bytan_llm_api_key="k", bytan_llm_model="m"
    )
    monkeypatch.setattr(services, "get_settings", lambda: settings)
    monkeypatch.setattr(services, "OpenRouterPlanExtractor", SpyExtractor)
    monkeypatch.setattr(services, "OpenRouterProvider", SpyProvider)

    def use(**limits):
        guard = LlmUsageGuard(**limits)
        app.dependency_overrides[get_llm_usage_guard] = lambda: guard

    use()
    yield use
    app.dependency_overrides.pop(get_llm_usage_guard, None)


def test_anonymous_requests_never_call_the_paid_extractor(client, paid):
    assert client.post(CHAT, json=BODY).status_code == 200
    assert client.post(STREAM, json=BODY).status_code == 200
    assert SpyExtractor.calls == 0


def test_signed_in_request_uses_the_paid_extractor(client, paid):
    login(client, "paid-ok@example.com")
    assert client.post(CHAT, json=BODY).status_code == 200
    assert SpyExtractor.calls == 1


def test_account_rate_limit_returns_documented_429(client, paid):
    paid(account_rate=1)
    login(client, "paid-rate@example.com")
    assert client.post(CHAT, json=BODY).status_code == 200
    response = client.post(CHAT, json=BODY)
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "assistant_rate_limited"
    assert int(response.headers["Retry-After"]) >= 1
    assert SpyExtractor.calls == 1


def test_ip_rate_limit_applies_across_accounts(client, paid):
    paid(ip_rate=1)
    login(client, "paid-ip-a@example.com")
    assert client.post(CHAT, json=BODY).status_code == 200
    login(client, "paid-ip-b@example.com")
    assert client.post(CHAT, json=BODY).status_code == 429
    assert SpyExtractor.calls == 1


def test_stream_reports_the_limit_as_an_error_event(client, paid):
    paid(account_rate=1)
    login(client, "paid-stream@example.com")
    client.post(CHAT, json=BODY)
    response = client.post(STREAM, json=BODY)
    events = [json.loads(x[6:]) for x in response.text.splitlines() if x.startswith("data: ")]
    assert events[-1]["error"]["code"] == "assistant_rate_limited"
    assert events[-1]["http_status"] == 429
    assert SpyExtractor.calls == 1


def test_budget_exhaustion_stops_paid_calls(client, paid):
    paid(budget_calls=1)
    login(client, "paid-budget@example.com")
    assert client.post(CHAT, json=BODY).status_code == 200
    response = client.post(CHAT, json=BODY)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "assistant_budget_exhausted"
    assert SpyExtractor.calls == 1


def test_window_expiry_restores_capacity():
    now = [0.0]
    guard = LlmUsageGuard(account_rate=1, rate_window=10, clock=lambda: now[0])
    with guard.lease("a", "ip"):
        pass
    with pytest.raises(AssistantRateLimitedError), guard.lease("a", "ip"):
        pass
    now[0] = 11.0
    with guard.lease("a", "ip"):
        pass


def test_concurrent_calls_per_account_are_limited():
    guard = LlmUsageGuard(account_concurrent=1)
    entered, release = threading.Event(), threading.Event()

    def hold():
        with guard.lease("a", "ip"):
            entered.set()
            release.wait(5)

    worker = threading.Thread(target=hold)
    worker.start()
    assert entered.wait(5)
    try:
        with pytest.raises(AssistantRateLimitedError), guard.lease("a", "ip"):
            pass
    finally:
        release.set()
        worker.join()
    with guard.lease("a", "ip"):
        pass
