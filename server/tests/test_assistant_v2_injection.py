"""Wrong facts injected into the scripted model's text: the fact check must stop each one (spec §8.9, §10.2).

Each case lets the model look something up first, then write one wrong sentence after a true one. The true
sentence reaches the student, the wrong one never does, the rest of the answer is dropped and replaced by the
template summary, and the turn logs one violation without the text.
"""

import logging

import pytest

from bytan.db import SessionLocal
from bytan.plan_service import PlanService
from tests.assistant_v2 import events, make_chat, make_env, run_turn, scripted

GOOD = "Смотрю данные по курсу. "
LOOKUP_ML = {"calls": [{"name": "get_sections", "arguments": {"code": "INF361"}}]}
LOOKUP_451 = {"calls": [{"name": "get_course", "arguments": {"code": "INF451"}}]}
LOOKUP_380 = {"calls": [{"name": "get_course", "arguments": {"code": "INF380"}}]}

CASES = {
    "unknown course code": ([LOOKUP_ML], "Добавил INF999 в план."),
    "unknown section code": ([LOOKUP_ML], "Практика INF361-07P свободна."),
    "wrong credits": ([LOOKUP_ML], "INF361 стоит 9 кр."),
    "invented credit total": ([LOOKUP_ML], "Теперь в плане 47 кр."),
    "wrong seats": ([LOOKUP_ML], "В INF361-01P осталось 7 мест."),
    "full when it is not": ([LOOKUP_ML], "INF361-02P заполнена."),
    "wrong time": ([LOOKUP_ML], "INF361-01P начинается в 07:45."),
    "wrong weekday": ([LOOKUP_ML], "INF361-01P стоит в понедельник."),
    "locked called available": ([LOOKUP_451], "INF451 доступен для записи."),
    "unknown called available": ([LOOKUP_380], "INF380 доступен."),
    "available called locked": ([LOOKUP_ML, {"calls": [{"name": "get_course", "arguments": {"code": "INF361"}}]}],
                                "INF361 заблокирован."),
}


@pytest.mark.parametrize("name", CASES)
def test_a_wrong_sentence_is_stopped_and_logged_without_its_text(name, caplog):
    rounds, wrong = CASES[name]
    caplog.set_level(logging.INFO, logger="bytan.assistant")
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(*rounds, {"text": GOOD + wrong + " Это должно пропасть."}))
        frames = run_turn(env, make_chat(db, env), text="расскажи")
    text = events(frames, "done")[0]["text"]
    shown = "".join(d["text"] for d in events(frames, "delta"))
    assert text.startswith(GOOD.strip())
    assert wrong not in shown and "Это должно пропасть" not in shown
    assert "Ответ остановлен" in text  # the template summary follows the true part
    lines = [r.getMessage() for r in caplog.records]
    assert sum("fact_check_violation" in line for line in lines) == 1
    assert not any(wrong in line or "07:45" in line for line in lines)  # the log names the kind, never the text


def test_a_preamble_before_tool_calls_is_never_shown_even_when_it_is_wrong():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"text": "Добавляю INF999. ", "calls": [{"name": "edit_plan", "arguments": {"add": ["INF271"]}}]},
            {"text": "Добавил INF271."}))
        frames = run_turn(env, make_chat(db, env), text="добавь INF271")
        shown = "".join(d["text"] for d in events(frames, "delta"))
        assert "INF999" not in shown and "Добавляю" not in shown
        assert "Добавил INF271" in shown
        assert PlanService(db, env.account, env.loader).view("s5").version == 1  # the call ran


def test_a_question_title_with_a_wrong_code_is_not_shown():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "ask_question", "arguments": {"purpose": "choose_elective", "ref": "INF3XX",
                                                             "title": "Какой электив из INF999 взять?"}}]}))
        frames = run_turn(env, make_chat(db, env), text="помоги выбрать")
    assert not events(frames, "question")
    assert "Ответ остановлен" in events(frames, "done")[0]["text"]


def test_clarify_labels_are_checked_like_text():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "find_courses", "arguments": {"query": "MAT"}}]},
            {"calls": [{"name": "ask_question", "arguments": {
                "purpose": "clarify", "title": "Какую математику?",
                "options": [{"label": "MAT351 Optimization Methods, 9 кр"}, {"label": "MAT201"}]}}]}))
        frames = run_turn(env, make_chat(db, env), text="добавь математику")
    assert not events(frames, "question")
    assert "Ответ остановлен" in events(frames, "done")[0]["text"]


def test_a_true_answer_passes_untouched():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            LOOKUP_ML, {"text": "INF361 доступен, 4 кр. Практика INF361-01P идёт в четверг в 10:30, там 2 места."}))
        frames = run_turn(env, make_chat(db, env), text="что с INF361?")
    assert "Ответ остановлен" not in events(frames, "done")[0]["text"]
