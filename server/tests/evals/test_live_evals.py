"""Live evals (spec §10.2): the golden scenarios against a real model, three runs each (pass^3). Run by hand with
BYTAN_LIVE_EVALS=1 and a model key; without it they are skipped, because the test command in HANDOFF resets
`addopts`, so a marker alone would not keep a plain `pytest` away from the model."""

import os

import pytest
from sqlalchemy import text

from bytan.assistant import llm
from bytan.db import Base, SessionLocal, engine
from tests.evals.harness import check, load, run_scenario, scenario_files

LIVE = os.getenv("BYTAN_LIVE_EVALS") == "1"
RUNS = 3


MODEL_ERRORS: list[str] = []


def live_provider(_rounds):
    """The real client; the scripted rounds of the scenario are ignored. A failed call is recorded, because the
    agent would otherwise answer from the keyword router and the run would score the router, not the model."""

    async def call(*args, **kwargs):
        call.seen.append(args)  # the harness counts model calls from `seen`, as it does for the scripted provider
        try:
            async for part in llm.stream_chat(*args, **kwargs):
                yield part
        except llm.LLMError as error:
            MODEL_ERRORS.append(str(error))
            raise

    call.seen = []
    return call


@pytest.mark.live_llm
@pytest.mark.skipif(not LIVE, reason="live evals call a real model: set BYTAN_LIVE_EVALS=1")
@pytest.mark.parametrize("path", [p for p in scenario_files() if "golden" in load(p)], ids=lambda p: p.stem)
def test_golden_scenario_passes_three_times(path):
    scenario = load(path)
    failures = []
    for run in range(1, RUNS + 1):
        _empty_database()  # each run is a fresh student, as separate tests would be
        MODEL_ERRORS.clear()
        with SessionLocal() as db:
            try:
                check(run_scenario(db, scenario, provider_factory=live_provider), scenario["expect"])
            except AssertionError as error:
                failures.append(f"run {run}: {error}")
        if MODEL_ERRORS:
            pytest.fail(f"run {run}: the model call failed, so the router answered instead: {MODEL_ERRORS[0]}")
    assert not failures, f"{len(failures)}/{RUNS} runs failed:\n" + "\n".join(failures)


def _empty_database():
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} CASCADE"))

