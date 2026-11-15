"""Live evals (spec §10.2): the golden scenarios against a real model, three runs each (pass^3). Run by hand with
BYTAN_LIVE_EVALS=1 and a model key; without it they are skipped, because the test command in HANDOFF resets
`addopts`, so a marker alone would not keep a plain `pytest` away from the model."""

import os

import pytest

from bytan.assistant import llm
from bytan.db import SessionLocal
from tests.evals.harness import check, load, run_scenario, scenario_files

LIVE = os.getenv("BYTAN_LIVE_EVALS") == "1"
RUNS = 3


def live_provider(_rounds):
    """The real client; the scripted rounds of the scenario are ignored."""
    return llm.stream_chat


@pytest.mark.live_llm
@pytest.mark.skipif(not LIVE, reason="live evals call a real model: set BYTAN_LIVE_EVALS=1")
@pytest.mark.parametrize("path", [p for p in scenario_files() if "golden" in load(p)], ids=lambda p: p.stem)
def test_golden_scenario_passes_three_times(path):
    scenario = load(path)
    for _ in range(RUNS):
        with SessionLocal() as db:
            check(run_scenario(db, scenario, provider_factory=live_provider), scenario["expect"])

