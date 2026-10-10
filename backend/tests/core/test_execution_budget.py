"""Native turn deadlines reach blocking upstream reads and release request context."""

import httpx
import pytest

from app.core.execution_budget import (
    ExecutionDeadlineExceeded,
    execution_budget,
    remaining_seconds,
)
from app.repositories.sdu_platform.http import SduPlatformHttp


def test_expired_budget_prevents_upstream_read_and_restores_default():
    calls = []
    transport = httpx.MockTransport(lambda request: calls.append(request))
    with execution_budget(-1), pytest.raises(ExecutionDeadlineExceeded):
        SduPlatformHttp("https://synthetic.test", transport).get_json("/api/read", "synthetic")
    assert not calls
    assert remaining_seconds() is None


def test_read_timeout_is_bounded_by_remaining_native_turn_budget():
    seen = []

    def handler(request):
        seen.append(request.extensions["timeout"])
        return httpx.Response(200, json={"ok": True})

    with execution_budget(0.5):
        assert SduPlatformHttp("https://synthetic.test", httpx.MockTransport(handler)).get_json(
            "/api/read", "synthetic"
        ) == {"ok": True}
    assert all(0 < value <= 0.5 for value in seen[0].values())
    assert remaining_seconds() is None
