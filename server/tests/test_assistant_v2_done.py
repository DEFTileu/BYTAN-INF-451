"""«Готово» typed is the «Готово» button: finalize_plan with no model call (golden 11, 26, 30)."""

import pytest

from bytan.db import SessionLocal
from bytan.plan_service import PlanService
from bytan.schemas import ChooseElectiveOp, SkipSlotOp
from tests.assistant_v2 import events, make_chat, make_env, run_turn, scripted


@pytest.mark.parametrize("text", ["готово", "Готово!", "done", "Done.", "finish", "дайын", "собери чеклист", "ну всё, готово"])
def test_done_typed_runs_finalize_without_the_model_and_asks_to_confirm(text):
    with SessionLocal() as db:
        provider = scripted()
        env = make_env(db, provider=provider, language="ru")
        frames = run_turn(env, make_chat(db, env), text=text)
    assert provider.seen == []
    assert [t["name"] for t in events(frames, "tool")] == ["finalize_plan"]
    assert [q["purpose"] for q in events(frames, "question")] == ["confirm"]
    assert events(frames, "question")[0]["ref"] == "finalize"


def test_done_typed_on_a_clean_plan_builds_the_checklist():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(), language="en")
        PlanService(db, env.account, env.loader, env.clock).apply(
            "s5", [ChooseElectiveOp(slot="INF3XX", code="INF361"), SkipSlotOp(slot="HUM3XX")], "student", None, "setup")
        frames = run_turn(env, make_chat(db, env), text="done")
    assert not events(frames, "question")
    assert [c["kind"] for c in events(frames, "card")] == ["checklist"]
    assert "checklist is ready" in events(frames, "done")[0]["text"]


@pytest.mark.parametrize("text", ["готово ли расписание?", "done with INF351, what about INF352", "почти готово, добавь INF271"])
def test_a_longer_message_with_the_word_still_goes_to_the_model(text):
    with SessionLocal() as db:
        provider = scripted({"text": "Смотрю."})
        env = make_env(db, provider=provider, language="ru")
        run_turn(env, make_chat(db, env), text=text)
    assert len(provider.seen) == 1


