from __future__ import annotations

from typing import Optional

import pytest

from app.ai.orchestration.assistant import Assistant
from app.ai.orchestration.provider import ScriptedProvider
from app.ai.tools.registry import ToolRegistry


@pytest.fixture
def fake_model() -> ScriptedProvider:
    return ScriptedProvider()


@pytest.fixture
def registry() -> ToolRegistry:
    """Tools backed by the committed synthetic fixture — no database, no network."""

    return ToolRegistry()


@pytest.fixture
def assistant_factory(registry: ToolRegistry):
    def build(provider: ScriptedProvider, system_prompt: Optional[str] = None) -> Assistant:
        return Assistant(provider, registry=registry, system_prompt=system_prompt)

    return build


@pytest.fixture
def assistant(fake_model: ScriptedProvider, assistant_factory) -> Assistant:
    return assistant_factory(fake_model)
