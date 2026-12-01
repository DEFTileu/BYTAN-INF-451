"""What BYTAN sends to OpenRouter, and what it logs (usage only, never text)."""

import json
import logging

import httpx
import pytest

from bytan.assistant import llm
from bytan.config import Settings

CHUNKS = [
    {"provider": "Fireworks", "choices": [{"delta": {"content": "Hi "}}]},
    {"choices": [{"delta": {"content": "student"}}]},
    {"choices": [{"delta": {}}], "usage": {
        "prompt_tokens": 900, "completion_tokens": 12, "cost": 0.0001,
        "prompt_tokens_details": {"cached_tokens": 640}, "completion_tokens_details": {"reasoning_tokens": 0}}},
]


@pytest.fixture
def openrouter(monkeypatch):
    sent = {}

    def handler(request: httpx.Request) -> httpx.Response:
        sent["body"] = json.loads(request.content)
        stream = "".join(f"data: {json.dumps(c)}\n\n" for c in CHUNKS) + "data: [DONE]\n\n"
        return httpx.Response(200, text=stream)

    real = httpx.AsyncClient
    monkeypatch.setattr(llm.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setattr(llm, "settings", lambda: Settings(openrouter_key="k"))
    return sent


async def collect(**kwargs):
    return [part async for part in llm.stream_chat([{"role": "user", "content": "secret question"}], [], **kwargs)]


@pytest.mark.anyio
async def test_request_turns_thinking_off_and_keeps_data_private(openrouter):
    parts = await collect(session_id="chat123")
    assert [p["text"] for p in parts] == ["Hi ", "student"]
    body = openrouter["body"]
    assert body["reasoning"] == {"effort": "none"}
    assert body["provider"] == {"require_parameters": True, "zdr": True, "data_collection": "deny",
                                "ignore": ["deepseek"]}
    assert body["session_id"] == "chat123"
    assert "order" not in body["provider"] and "sort" not in body["provider"]


@pytest.mark.anyio
async def test_model_rounds_share_a_client_until_the_turn_ends(openrouter, monkeypatch):
    clients = []
    create_client = llm.httpx.AsyncClient

    def track(**kwargs):
        client = create_client(**kwargs)
        clients.append(client)
        return client

    monkeypatch.setattr(llm.httpx, "AsyncClient", track)
    async with llm.turn_provider() as provider:
        for _ in range(2):
            parts = [part async for part in provider([], [], session_id="same-chat")]
            assert [part["text"] for part in parts] == ["Hi ", "student"]
        assert len(clients) == 1 and not clients[0].is_closed
    assert clients[0].is_closed


@pytest.mark.anyio
async def test_usage_is_logged_without_content(openrouter, caplog):
    with caplog.at_level(logging.INFO, logger="bytan.assistant.llm"):
        await collect()
    line = next(r.getMessage() for r in caplog.records if r.getMessage().startswith("llm_call"))
    assert "gen_ai.provider=Fireworks" in line and "cached_tokens=640" in line
    assert "gen_ai.usage.input_tokens=900" in line and "cost=0.0001" in line and "ttft_ms=" in line
    assert "secret" not in line and "student" not in line


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_error_body_is_not_logged_and_network_errors_become_llm_errors(monkeypatch, caplog):
    def refuse(request):
        return httpx.Response(404, json={"error": {"code": 404, "message": "echo: secret question"}})

    real = httpx.AsyncClient
    monkeypatch.setattr(llm.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(refuse), **kw))
    monkeypatch.setattr(llm, "settings", lambda: Settings(openrouter_key="k"))
    with caplog.at_level(logging.INFO, logger="bytan.assistant.llm"), pytest.raises(llm.LLMError):
        await collect()
    assert all("secret" not in r.getMessage() for r in caplog.records)
    assert any(r.getMessage().startswith("llm_call gen_ai") for r in caplog.records)  # failed calls are counted too

    def drop(request):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(llm.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(drop), **kw))
    with pytest.raises(llm.LLMError):
        await collect()
