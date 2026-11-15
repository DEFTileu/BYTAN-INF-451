import os

import pytest


def pytest_configure(config):
    config.addinivalue_line("markers", "live_llm: runs the golden scenarios against a real model; set BYTAN_LIVE_EVALS=1")


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """The offline evals answer from the scenario's script. Anything that reaches the real client fails the test,
    whatever key the environment holds; only the live layer (BYTAN_LIVE_EVALS=1) may call a model."""
    if os.getenv("BYTAN_LIVE_EVALS") == "1":
        return
    from bytan.assistant import llm

    def refuse(*args, **kwargs):
        raise AssertionError("an offline eval tried to call a real model")

    monkeypatch.setattr(llm, "stream_chat", refuse)
