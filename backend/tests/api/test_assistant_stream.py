import json

from app.api.dependencies.services import get_assistant_service
from app.core.errors import SduSessionExpiredError
from app.main import app
from app.repositories.fixtures import FixtureRepository
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


def events(text):
    return [
        json.loads(line.removeprefix("data: "))
        for line in text.splitlines()
        if line.startswith("data: ")
    ]


def test_stream_returns_progress_and_final_response_with_seat_data(client):
    response = client.post("/api/v1/assistant/chat/stream", json={"message": "Show quotas INF351"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["x-accel-buffering"] == "no"
    received = events(response.text)
    assert [e["event"] for e in received] == ["status", "result"]
    assert received[-1]["result"]["section_details"]
    assert received[-1]["result"]["sections"]


def test_stream_emits_status_before_the_service_runs():
    repository = FixtureRepository()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))
    calls = []
    service.chat = lambda *args, **kwargs: calls.append(1)
    stream = service.stream(None, account=None)
    assert "event: status" in next(stream)
    assert calls == []
    stream.close()


def test_upstream_failure_after_stream_starts_is_a_safe_error_event(client):
    repository = FixtureRepository()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))

    def fail(*args, **kwargs):
        raise SduSessionExpiredError("Sign in with SDU again.")

    service.chat = fail
    app.dependency_overrides[get_assistant_service] = lambda: service
    try:
        response = client.post(
            "/api/v1/assistant/chat/stream", json={"message": "Show quotas INF351"}
        )
    finally:
        app.dependency_overrides.pop(get_assistant_service)
    received = events(response.text)
    assert [e["event"] for e in received] == ["status", "error"]
    assert received[-1]["http_status"] == 401
    assert received[-1]["error"]["code"] == "sdu_session_expired"


def test_model_failure_falls_back_to_grounded_section_data_on_json_endpoint(client):
    repository = FixtureRepository()

    class FailedExtractor:
        def extract(self, message):
            raise RuntimeError("private upstream detail")

    service = AssistantService(
        repository, StudentResolver(CatalogService(repository)), FailedExtractor()
    )
    app.dependency_overrides[get_assistant_service] = lambda: service
    try:
        response = client.post("/api/v1/assistant/chat", json={"message": "Show quotas INF351"})
    finally:
        app.dependency_overrides.pop(get_assistant_service)
    assert response.status_code == 200
    result = response.json()
    assert result["intent"] == "list_sections"
    assert result["tools_called"] == ["list_sections"]
    assert result["section_details"]
    assert {section["course_code"] for section in result["section_details"]} == {"INF351"}
    assert "private" not in response.text
