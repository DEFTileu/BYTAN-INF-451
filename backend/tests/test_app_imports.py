from app.main import app


def test_app_imports_and_builds_its_openapi_schema() -> None:
    assert app.openapi()["paths"]
