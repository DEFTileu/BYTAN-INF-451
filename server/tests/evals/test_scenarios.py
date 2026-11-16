"""Offline evals (spec §10.2): every YAML scenario, with the model's answers scripted in it. No network, no model."""

import pytest

from bytan.db import SessionLocal
from tests.evals.harness import check, load, run_scenario, scenario_files


@pytest.mark.parametrize("path", scenario_files(), ids=lambda p: p.stem)
def test_scenario(path):
    scenario = load(path)
    with SessionLocal() as db:
        run = run_scenario(db, scenario)
        check(run, scenario["expect"])


def test_the_offline_evals_cannot_reach_a_model():
    from bytan.assistant import llm

    with pytest.raises(AssertionError, match="real model"):
        llm.stream_chat([], [])
