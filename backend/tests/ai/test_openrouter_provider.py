"""Native OpenRouter contract tests use only mocked HTTP, never a model or portal."""

from __future__ import annotations

import json

import httpx
import pytest

from app.ai.orchestration.openrouter import DEFAULT_MODEL, OPENROUTER_URL, OpenRouterProvider
from app.ai.orchestration.provider import (
    ModelCall,
    ModelResponse,
    ProviderError,
    ScriptedProvider,
    get_provider,
)

TOOL = {
    "name": "build_timetable",
    "description": "Build schedules using deterministic backend algorithms.",
    "parameters": {
        "type": "object",
        "properties": {"course_codes": {"type": "array", "items": {"type": "string"}}},
        "required": ["course_codes"],
        "additionalProperties": False,
    },
}


def model_call(**values):
    return ModelCall(
        system="Use only provided backend results.",
        messages=[{"role": "user", "content": "Build my schedule with a free Friday."}],
        tools=[TOOL],
        **values,
    )


def tool_message(**values):
    return {
        "role": "assistant",
        "content": None,
        "tool_calls": [
            {
                "id": "call_schedule_1",
                "type": "function",
                "function": {
                    "name": "build_timetable",
                    "arguments": '{"course_codes":["INF101"]}',
                },
            }
        ],
        **values,
    }


def response_payload(message=None, finish="stop", **values):
    return {
        "choices": [
            {
                "finish_reason": finish,
                "message": message or {"role": "assistant", "content": "Returned schedules."},
            }
        ],
        **values,
    }


def provider_for(payload, *, status=200, requests=None):
    def handle(request):
        if requests is not None:
            requests.append(request)
        return httpx.Response(status, json=payload)

    return OpenRouterProvider(
        "synthetic-private-key", client=httpx.Client(transport=httpx.MockTransport(handle))
    )


def test_native_round_trip_preserves_calls_and_tools_on_every_request():
    requests = []
    payloads = [
        response_payload(
            tool_message(content="Unverified prose must not become final text."),
            "tool_calls",
            usage={"prompt_tokens": 50, "completion_tokens": 20},
        ),
        response_payload(usage={"prompt_tokens": 70, "completion_tokens": 10}),
    ]

    def handle(request):
        requests.append(request)
        return httpx.Response(200, json=payloads.pop(0))

    provider = OpenRouterProvider(
        "synthetic-private-key",
        "configured/model",
        client=httpx.Client(transport=httpx.MockTransport(handle)),
    )
    call = model_call(timeout_seconds=4.5, max_output_tokens=300)
    first = provider.complete(call)
    assert first.tool_name == "build_timetable"
    assert first.tool_call_id == "call_schedule_1"
    assert first.tool_arguments == {"course_codes": ["INF101"]}
    assert first.text is None
    assert (first.input_tokens, first.output_tokens) == (50, 20)
    second = provider.complete(
        ModelCall(
            system=call.system,
            messages=[
                *call.messages,
                first.assistant_message(),
                {
                    "role": "tool",
                    "tool_call_id": first.tool_call_id,
                    "content": json.dumps(
                        {
                            "status": "ok",
                            "tool": "build_timetable",
                            "data": {"found": True, "search_complete": False},
                        }
                    ),
                },
            ],
            tools=call.tools,
        )
    )
    assert second.text == "Returned schedules."
    assert second.tool_name is None
    assert (second.input_tokens, second.output_tokens) == (70, 10)
    for request in requests:
        assert str(request.url) == OPENROUTER_URL
        body = json.loads(request.content)
        assert body["model"] == "configured/model"
        assert body["tools"] == [{"type": "function", "function": TOOL}]
        assert body["tool_choice"] == "auto"
        assert body["parallel_tool_calls"] is False
        assert body["reasoning"] == {"enabled": False}
        assert body["provider"] == {"require_parameters": True}
        assert "synthetic-private-key" not in request.content.decode()
    initial = json.loads(requests[0].content)
    assert initial["max_tokens"] == 300
    assert requests[0].extensions["timeout"]["read"] == 4.5 / 4
    continuation = json.loads(requests[1].content)["messages"]
    assert continuation[-2]["tool_calls"][0]["id"] == continuation[-1]["tool_call_id"]
    assert "Unverified prose" not in json.dumps(continuation)


def test_absent_or_invalid_usage_remains_unknown_and_reasoning_is_not_returned():
    provider = provider_for(
        response_payload(
            {"role": "assistant", "content": "Safe answer.", "reasoning": "private reasoning"},
            usage={"prompt_tokens": -1, "completion_tokens": True},
        )
    )
    result = provider.complete(model_call())
    assert (result.input_tokens, result.output_tokens) == (None, None)
    assert "private reasoning" not in repr(result)
    assert "reasoning" not in result.assistant_message()
    assert provider_for(response_payload()).complete(model_call()).input_tokens is None


def test_factory_preserves_fake_and_configured_real_model():
    assert isinstance(get_provider(), ScriptedProvider)
    real = get_provider("openrouter", api_key="synthetic-private-key", model="configured/model")
    assert isinstance(real, OpenRouterProvider)
    assert real.model == "configured/model"
    assert get_provider("openrouter", api_key="synthetic-private-key").model == DEFAULT_MODEL
    with pytest.raises(NotImplementedError):
        get_provider("unknown")


def test_old_scripted_provider_and_responses_remain_usable_without_native_ids():
    response = ModelResponse(
        tool_name="build_timetable", tool_arguments={"course_codes": ["INF101"]}
    )
    scripted = ScriptedProvider([response])
    assert scripted.complete(model_call()) is response
    assert response.wants_tool
    with pytest.raises(ProviderError, match="invalid response"):
        response.assistant_message()


@pytest.mark.parametrize(
    ("arguments", "call_id"),
    [
        ("[]", "call_1"),
        ("null", "call_1"),
        ('"text"', "call_1"),
        ('{"x":', "call_1"),
        ('{"x":NaN}', "call_1"),
        ('{"x":1,"x":2}', "call_1"),
        ("{}", ""),
        ("{}", None),
        ("{}", "private@example.com"),
    ],
)
def test_invalid_call_arguments_and_ids_are_never_executable(arguments, call_id):
    message = tool_message()
    message["tool_calls"][0]["id"] = call_id
    message["tool_calls"][0]["function"]["arguments"] = arguments
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload(message, "tool_calls")).complete(model_call())
    assert error.value.code == "invalid_response"


def test_duplicate_native_call_id_after_a_previous_result_is_rejected():
    previous = tool_message()
    call = ModelCall(
        system="Use validated tools.",
        messages=[
            {"role": "user", "content": "Build a schedule."},
            previous,
            {"role": "tool", "tool_call_id": "call_schedule_1", "content": '{"status":"ok"}'},
        ],
        tools=[TOOL],
    )
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload(previous, "tool_calls")).complete(call)
    assert error.value.code == "invalid_response"


@pytest.mark.parametrize("second_id", ["another_call", "call_schedule_1"])
def test_multiple_calls_reject_entire_batch_even_when_ids_are_duplicated(second_id):
    message = tool_message()
    other = tool_message()["tool_calls"][0]
    other["id"] = second_id
    message["tool_calls"].append(other)
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload(message, "tool_calls")).complete(model_call())
    assert error.value.code == "multiple_tool_calls"


@pytest.mark.parametrize(
    ("payload", "code"),
    [
        (response_payload(tool_message(), "length"), "truncated"),
        (response_payload(finish="content_filter"), "refusal"),
        (response_payload({"role": "assistant", "refusal": "private upstream refusal"}), "refusal"),
        (response_payload(finish=None), "invalid_response"),
        (response_payload(finish="unexpected"), "invalid_response"),
        (response_payload({"role": "tool", "content": "Wrong role."}), "invalid_response"),
        (response_payload({"role": "assistant", "content": ""}), "invalid_response"),
        (response_payload({"role": "assistant", "content": []}), "invalid_response"),
        (
            response_payload({"role": "assistant", "content": "Query", "tool_calls": ""}),
            "invalid_response",
        ),
        (response_payload(tool_message(), "stop"), "invalid_response"),
        ({"choices": []}, "invalid_response"),
        ({"choices": ["wrong shape"]}, "invalid_response"),
        ({"choices": [{"message": []}]}, "invalid_response"),
        ({"error": {"message": "private upstream details"}}, "invalid_response"),
        ([], "invalid_response"),
    ],
)
def test_malformed_truncated_and_refused_responses_are_safe(payload, code):
    with pytest.raises(ProviderError) as error:
        provider_for(payload).complete(model_call())
    assert error.value.code == code
    assert "private upstream" not in str(error.value)


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (400, "unsupported_parameters"),
        (404, "unsupported_parameters"),
        (422, "unsupported_parameters"),
        (429, "rate_limit"),
        (401, "unavailable"),
        (503, "unavailable"),
    ],
)
def test_http_failures_are_sanitized_and_never_automatically_retried(status, code):
    requests = []
    with pytest.raises(ProviderError) as error:
        provider_for(
            {"error": "synthetic-private-key private student"}, status=status, requests=requests
        ).complete(model_call())
    assert error.value.code == code
    assert len(requests) == 1
    assert "synthetic-private-key" not in repr(error.value)
    assert "private student" not in str(error.value)


@pytest.mark.parametrize(
    ("exception", "code"),
    [(httpx.ReadTimeout, "timeout"), (httpx.ConnectError, "unavailable")],
)
def test_transport_failure_is_sanitized(exception, code):
    def handle(request):
        raise exception("synthetic-private-key private upstream body", request=request)

    provider = OpenRouterProvider(
        "synthetic-private-key", client=httpx.Client(transport=httpx.MockTransport(handle))
    )
    with pytest.raises(ProviderError) as error:
        provider.complete(model_call())
    assert error.value.code == code
    assert "synthetic-private-key" not in repr(error.value)
    assert error.value.__suppress_context__


def test_elapsed_deadline_does_not_return_a_late_model_result(monkeypatch):
    times = iter([0.0, 2.0])
    monkeypatch.setattr("app.ai.orchestration.openrouter.monotonic", lambda: next(times))
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload()).complete(model_call(timeout_seconds=1.0))
    assert error.value.code == "timeout"


@pytest.mark.parametrize("timeout", [0, -1, float("nan"), float("inf"), True, "15"])
def test_invalid_time_budget_fails_before_http(timeout):
    requests = []
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload(), requests=requests).complete(
            model_call(timeout_seconds=timeout)
        )
    assert error.value.code == "invalid_request"
    assert not requests


def test_adapter_caps_each_transport_timeout_to_fifteen_seconds():
    requests = []
    provider_for(response_payload(), requests=requests).complete(model_call(timeout_seconds=100))
    assert requests[0].extensions["timeout"]["read"] == 15 / 4


def test_streaming_deadline_stops_a_slow_body_and_closes_the_response(monkeypatch):
    times = iter([0.0, 0.0, 0.1, 1.1])
    monkeypatch.setattr("app.ai.orchestration.openrouter.monotonic", lambda: next(times))

    class SlowBody(httpx.SyncByteStream):
        closed = False

        def __iter__(self):
            yield b'{"choices":'
            yield b"[]}"  # Arrives after the overall deadline, despite transport progress.

        def close(self):
            self.closed = True

    body = SlowBody()
    transport = httpx.MockTransport(lambda request: httpx.Response(200, stream=body))
    provider = OpenRouterProvider("synthetic-key", client=httpx.Client(transport=transport))
    with pytest.raises(ProviderError) as error:
        provider.complete(model_call(timeout_seconds=1))
    assert error.value.code == "timeout"
    assert body.closed


def test_oversized_stream_stops_before_reading_the_remaining_body():
    class HugeBody(httpx.SyncByteStream):
        closed = False

        def __iter__(self):
            yield b"x" * 64001
            raise AssertionError("The rest of an oversized response must not be consumed.")

        def close(self):
            self.closed = True

    body = HugeBody()
    transport = httpx.MockTransport(lambda request: httpx.Response(200, stream=body))
    provider = OpenRouterProvider("synthetic-key", client=httpx.Client(transport=transport))
    with pytest.raises(ProviderError) as error:
        provider.complete(model_call())
    assert error.value.code == "invalid_response"
    assert body.closed


@pytest.mark.parametrize(
    "messages",
    [
        [{"role": "user", "content": "Query", "student_id": "private"}],
        [{"role": "tool", "content": "{}", "tool_call_id": "orphan"}],
        [tool_message()],
        [tool_message(), {"role": "tool", "content": "{}", "tool_call_id": "wrong"}],
        [tool_message(), {"role": "user", "content": "No matching result."}],
        [{"role": "assistant", "content": "Query", "reasoning": "hidden"}],
        [{"role": "user", "content": "x" * 16001}],
    ],
)
def test_invalid_request_history_does_not_reach_http(messages):
    requests = []
    call = ModelCall(system="Use tools.", messages=messages, tools=[TOOL])
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload(), requests=requests).complete(call)
    assert error.value.code == "invalid_request"
    assert not requests


def test_duplicate_tool_specs_fail_before_http():
    requests = []
    call = model_call()
    call.tools.append(TOOL)
    with pytest.raises(ProviderError) as error:
        provider_for(response_payload(), requests=requests).complete(call)
    assert error.value.code == "invalid_request"
    assert not requests


def test_json_output_for_existing_extraction_interface_is_preserved():
    requests = []
    schema = {"type": "object", "properties": {"intent": {"type": "string"}}}
    call = ModelCall(
        system="Return JSON.",
        messages=[{"role": "user", "content": "Build."}],
        response_schema=schema,
    )
    result = provider_for(
        response_payload({"role": "assistant", "content": '{"intent":"build_timetable"}'}),
        requests=requests,
    ).complete(call)
    assert result.structured == {"intent": "build_timetable"}
    assert result.text is None
    body = json.loads(requests[0].content)
    assert body["response_format"]["json_schema"]["schema"] == schema
    assert "tools" not in body


def test_unconfigured_provider_fails_without_http():
    with pytest.raises(ProviderError) as error:
        OpenRouterProvider("").complete(model_call())
    assert error.value.code == "not_configured"


def test_a_tool_call_with_an_index_is_accepted():
    message = tool_message()
    message["tool_calls"][0]["index"] = 0
    response = provider_for(response_payload(message, "tool_calls")).complete(model_call())
    assert response.tool_name == "build_timetable"
    assert response.tool_call_id == "call_schedule_1"
