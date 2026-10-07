from fastapi.testclient import TestClient

from app.main import app


def test_app_imports_and_builds_its_openapi_schema() -> None:
    assert app.openapi()["paths"]


def test_conversation_routes_are_registered_and_require_authentication() -> None:
    path = "/api/v1/assistant/conversations"
    assert "get" in app.openapi()["paths"][path]
    with TestClient(app) as client:
        response = client.get(path, params={"offset": 0})
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"
