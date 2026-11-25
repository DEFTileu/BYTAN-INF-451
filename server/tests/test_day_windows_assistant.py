"""A hard day window is a relaxation the assistant can offer and apply, like a free day."""

import pytest

from bytan.assistant import questions
from bytan.db import SessionLocal
from bytan.plan_service import PlanService
from bytan.schemas import DayWindowInput, SetPreferencesOp
from tests.assistant_v2 import events, make_chat, make_env, make_ts, run_turn

HARD_FRIDAY = DayWindowInput(day="fri", latest_end="08:00", hard=True)  # no Friday class ends that early


@pytest.mark.parametrize("language, text", [
    ("ru", "Время в пт — только пожелание"), ("en", "fri hours as a wish only"), ("kk", "жм уақыты — тек қалау")])
def test_the_relax_question_offers_a_hard_day_window(language, text):
    with SessionLocal() as db:
        env = make_env(db, overlay="friday_trap", language=language)
        service = PlanService(db, env.account, env.loader)
        out = service.apply("s5", [SetPreferencesOp(day_windows=[HARD_FRIDAY])], "student", None)
        assert [(r.kind, r.ref) for r in out.view.diagnostics.relaxations] == [("day_window", "fri")]
        ts = make_ts(db, overlay="friday_trap", lang=language)
        ts.service = service
        ts.set_view(service.view("s5"))
        question = questions.build(ts, "relax", None)
        assert [(o.id, o.label) for o in question.options] == [("day_window:fri", text)]


def test_clicking_the_day_window_option_makes_that_window_soft_and_keeps_the_others():
    with SessionLocal() as db:
        env = make_env(db, overlay="friday_trap")
        chat = make_chat(db, env)
        service = PlanService(db, env.account, env.loader)
        windows = [DayWindowInput(day="mon", latest_end="17:00", hard=True, bias="early"), HARD_FRIDAY]
        service.apply("s5", [SetPreferencesOp(day_windows=windows)], "student", None)
        frames = run_turn(env, chat, action=("relax", ["day_window:fri"]))
        assert not events(frames, "error")
        got = {w.day: (w.hard, w.latest_end, w.bias) for w in service.view("s5").preferences.day_windows}
        assert got == {"mon": (True, "17:00", "early"), "fri": (False, "08:00", None)}
