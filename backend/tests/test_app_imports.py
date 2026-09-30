"""Guard: app.main must be importable and the OpenAPI schema must be valid.

A broken import or import cycle in app.main or its dependencies breaks the entire application.
This test catches that immediately, even if no route test happens to touch the broken module.
"""

from app.main import app


def test_app_main_imports() -> None:
    """Import app.main and verify the OpenAPI schema builds successfully.

    Raises:
        AssertionError: If the OpenAPI schema has no paths (broken routes or missing router).
    """

    schema = app.openapi()

    assert schema is not None, "app.openapi() returned None"
    assert "paths" in schema, "OpenAPI schema is missing 'paths' key"
    assert len(schema["paths"]) > 0, "OpenAPI schema has no paths (routes not registered)"
