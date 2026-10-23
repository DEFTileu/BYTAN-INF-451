"""Unexpected stream failures: a correlation id for operators, nothing private in logs or responses.

All inputs are synthetic. The canary strings stand in for student dialogue and for provider detail;
none of them may reach a log record or a client event.
"""

import json
import logging
import re
import uuid

from app.api.dependencies.services import get_assistant_service
from app.core.stream_diagnostics import record_unexpected_failure
from app.main import app
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver
from tests.api.test_assistant_conversations import create_chat, send

USER_CANARY = "canary-dialogue-7f3a"
PROVIDER_CANARY = "canary-provider-detail-91c2"
CORRELATION = re.compile(r"correlation_id=([0-9a-f]{32})")


def events(text):
    return [
        json.loads(line.removeprefix("data: "))
        for line in text.splitlines()
        if line.startswith("data: ")
    ]


def assert_safe_log(caplog, correlation_id):
    assert correlation_id in caplog.text
    assert "assistant_stream_failed" in caplog.text
    assert "error_type=RuntimeError" in caplog.text
    assert USER_CANARY not in caplog.text
    assert PROVIDER_CANARY not in caplog.text
    assert "2024-000123" not in caplog.text


def exploding_service():
    repository = FixtureRepository()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))

    def fail(*args, **kwargs):
        raise RuntimeError(f"{PROVIDER_CANARY} {USER_CANARY} student 2024-000123")

    service.chat = fail
    return service


def test_stateless_stream_failure_logs_correlation_id_and_returns_generic_error(client, caplog):
    app.dependency_overrides[get_assistant_service] = exploding_service
    try:
        with caplog.at_level(logging.ERROR):
            response = client.post(
                "/api/v1/assistant/chat/stream", json={"message": f"Show {USER_CANARY}"}
            )
    finally:
        app.dependency_overrides.pop(get_assistant_service)

    received = events(response.text)
    assert [e["event"] for e in received] == ["status", "error"]
    error = received[-1]
    assert error["http_status"] == 500
    assert error["error"]["code"] == "internal_error"
    assert error["error"]["message"] == "The assistant could not complete this request."
    correlation_id = error["error"]["details"]["correlation_id"]
    assert re.fullmatch(r"[0-9a-f]{32}", correlation_id)
    assert USER_CANARY not in response.text
    assert PROVIDER_CANARY not in response.text
    assert_safe_log(caplog, correlation_id)
    assert "operation=stateless_stream" in caplog.text


def test_persistent_stream_failure_logs_correlation_id_and_returns_generic_error(client, caplog):
    chat, _ = create_chat(client, "stream-diagnostics@example.com")
    app.dependency_overrides[get_assistant_service] = exploding_service
    try:
        with caplog.at_level(logging.ERROR):
            response, received = send(
                client, chat, f"Show sections INF271 {USER_CANARY}", str(uuid.uuid4())
            )
    finally:
        app.dependency_overrides.pop(get_assistant_service)

    assert response.status_code == 200
    assert received[-1]["event"] == "error"
    error = received[-1]
    assert error["http_status"] == 500
    assert error["error"]["code"] == "internal_error"
    assert error["error"]["message"] == "The assistant could not complete this request."
    correlation_id = error["error"]["details"]["correlation_id"]
    assert USER_CANARY not in response.text
    assert PROVIDER_CANARY not in response.text
    assert_safe_log(caplog, correlation_id)
    assert "operation=persistent_stream" in caplog.text


def test_stateless_service_failure_path_logs_only_the_safe_fields(caplog):
    service = exploding_service()
    with caplog.at_level(logging.ERROR):
        output = "".join(
            service.stream(AssistantChatRequest(message=f"Show {USER_CANARY}"), account=None)
        )

    correlation_id = CORRELATION.search(caplog.text).group(1)
    assert correlation_id in output
    assert "stateless_stream" in caplog.text
    assert_safe_log(caplog, correlation_id)


def test_diagnostic_records_type_and_location_but_never_message(caplog):
    def inner():
        raise ValueError(f"{USER_CANARY} {PROVIDER_CANARY}")

    try:
        inner()
    except ValueError as error:
        logger = logging.getLogger("tests.stream_diagnostics")
        with caplog.at_level(logging.ERROR, logger=logger.name):
            correlation_id = record_unexpected_failure(logger, "unit", error)

    assert len(correlation_id) == 32
    assert "error_type=ValueError" in caplog.text
    assert "location=test_assistant_stream_diagnostics.py:inner:" in caplog.text
    assert "operation=unit" in caplog.text
    assert USER_CANARY not in caplog.text
    assert PROVIDER_CANARY not in caplog.text
    assert [record.exc_info for record in caplog.records] == [None]
