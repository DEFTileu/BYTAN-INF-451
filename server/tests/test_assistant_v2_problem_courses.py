"""A course that cannot be placed (no sections, not in the timetable) is always named (golden 18)."""

import pytest

from bytan.db import SessionLocal
from tests.assistant_v2 import events, make_chat, make_env, run_turn, scripted

NOT_NAMED = {"text": "Расписание собрано без конфликтов. Остальные курсы встали."}

@pytest.mark.parametrize("language, text, sentence", [
    ("ru", "собери расписание", "INF352: SDU не отдала секции — курс не встаёт в расписание."),
    ("en", "build my timetable", "INF352: SDU gave no sections, so the course does not fit the timetable."),
    ("kk", "кестені құрастыр", "INF352: SDU секцияларды бермеді — курс кестеге сыймайды.")])
def test_a_reply_that_leaves_out_the_course_without_sections_gets_one_sentence(language, text, sentence):
    with SessionLocal() as db:
        env = make_env(db, overlay="sections_502", provider=scripted(NOT_NAMED), language=language)
        frames = run_turn(env, make_chat(db, env), text=text)
    done = events(frames, "done")[0]
    assert done["text"].endswith(sentence) and done["text"].count("INF352") == 1
    assert "".join(d["text"] for d in events(frames, "delta")) == done["text"]

def test_a_reply_that_names_the_course_gets_nothing_added():
    with SessionLocal() as db:
        env = make_env(db, overlay="sections_502", provider=scripted(
            {"text": "У INF352 в данных нет секций, остальные курсы встали."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="собери расписание")
    assert events(frames, "done")[0]["text"] == "У INF352 в данных нет секций, остальные курсы встали."

def test_the_sentence_is_not_repeated_in_the_same_chat():
    with SessionLocal() as db:
        env = make_env(db, overlay="sections_502", provider=scripted(NOT_NAMED), language="ru")
        chat = make_chat(db, env)
        first = events(run_turn(env, chat, text="собери расписание"), "done")[0]
        env.provider = scripted(NOT_NAMED)
        second = events(run_turn(env, chat, text="ещё раз"), "done")[0]
        other = make_chat(db, env)
        env.provider = scripted(NOT_NAMED)
        fresh = events(run_turn(env, other, text="собери расписание"), "done")[0]
    assert "INF352" in first["text"] and "INF352" not in second["text"] and "INF352" in fresh["text"]

def test_a_plan_without_problem_courses_gets_no_sentence():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted({"text": "Привет!"}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="привет")
    assert events(frames, "done")[0]["text"] == "Привет!"

def test_a_course_the_wishes_keep_out_is_named_with_that_reason():
    with SessionLocal() as db:
        env = make_env(db, overlay="friday_trap", provider=scripted(
            {"calls": [{"name": "set_preferences", "arguments": {"free_days": [{"day": "fri", "hard": True}]}}]},
            {"text": "Пятницу закрепил как свободную."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="пятница свободна")
    text = events(frames, "done")[0]["text"]
    assert text.endswith("INF351: курс не встаёт в расписание (из-за твоих пожеланий).")
