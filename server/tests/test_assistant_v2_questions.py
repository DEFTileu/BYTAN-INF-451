"""What a text turn shows the student: no text before tool calls (spec §8.2), and the questions the server asks when
the model leaves out a decision that is the student's (§8.4)."""

import pytest

from bytan.db import SessionLocal
from bytan.plan_service import PlanService
from tests.assistant_v2 import events, make_chat, make_env, run_turn, scripted


# ---------- the text before tool calls is the model's own ----------

def test_a_round_with_a_preamble_and_tool_calls_shows_nothing_of_the_preamble():
    preamble = "The student says \"возьму машинное обучение\" — this is a request to take a course. I'll search first. "
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"text": preamble, "calls": [{"name": "find_courses", "arguments": {"query": "Machine Learning"}}]},
            {"text": "I'll pull your record. ", "calls": [{"name": "get_academic_record", "arguments": {}}]},
            {"text": "INF361 Machine Learning, 4 кр, доступен."}))
        frames = run_turn(env, make_chat(db, env), text="возьму машинное обучение")
    shown = "".join(d["text"] for d in events(frames, "delta"))
    assert shown == "INF361 Machine Learning, 4 кр, доступен."
    assert preamble not in events(frames, "done")[0]["text"] and "pull your record" not in events(frames, "done")[0]["text"]


def test_the_preamble_stays_in_the_models_own_history():
    with SessionLocal() as db:
        provider = scripted({"text": "Ищу курс. ", "calls": [{"name": "find_courses", "arguments": {"query": "INF361"}}]},
                            {"text": "Нашёл INF361."})
        env = make_env(db, provider=provider)
        run_turn(env, make_chat(db, env), text="найди INF361")
    second = provider.seen[1]["messages"]
    assert any(m["role"] == "assistant" and m.get("content") == "Ищу курс. " for m in second)


def test_the_final_rounds_text_is_still_fact_checked_and_sent_by_sentence():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"text": "Смотрю. ", "calls": [{"name": "get_course", "arguments": {"code": "INF361"}}]},
            {"text": "INF361 доступен, 4 кр. Он открывает INF999. Это должно пропасть."}))
        frames = run_turn(env, make_chat(db, env), text="расскажи про INF361")
    deltas = [d["text"] for d in events(frames, "delta")]
    assert deltas[0] == "INF361 доступен, 4 кр. "
    shown = "".join(deltas)
    assert "INF999" not in shown and "Это должно пропасть" not in shown and "Ответ остановлен" in shown


# ---------- the server asks what the student has to decide ----------

def questions_of(frames):
    return [q["purpose"] for q in events(frames, "question")]


def test_s26_done_with_warnings_the_server_attaches_the_confirm_question():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"text": "Проверяю план. ", "calls": [{"name": "finalize_plan", "arguments": {}}]},
            {"text": "Есть замечания, подтверди."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="проверь план и подведи итог")
        assert questions_of(frames) == ["confirm"] and events(frames, "question")[0]["ref"] == "finalize"


def test_s26_the_confirm_question_outranks_another_one_the_model_asks():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "finalize_plan", "arguments": {}}]},
            {"calls": [{"name": "ask_question", "arguments": {"purpose": "choose_elective", "ref": "INF3XX", "title": "Какой электив?"}}]},
            {"text": "Подтверди кнопкой."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="проверь план и подведи итог")
        assert questions_of(frames) == ["confirm"]


def test_s25_several_matches_and_no_question_make_the_server_ask_which_course():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "find_courses", "arguments": {"query": "MAT"}}]},
            {"text": "Нашёл несколько курсов."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="добавь математику")
        q = events(frames, "question")[0]
        assert q["purpose"] == "clarify" and 2 <= len(q["options"]) <= 4
        assert q["options"][0]["label"].startswith("MAT") and q["title"] == "Какой курс ты имеешь в виду?"
        assert PlanService(db, env.account, env.loader).view("s5").version == 0


def test_server_picker_includes_every_course_in_a_short_elective_search():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "find_courses", "arguments": {"query": "HUM35"}}]},
            {"text": "Choose a course."}))
        frames = run_turn(env, make_chat(db, env), text="Add a HUM35 course")
        q = events(frames, "question")[0]
        assert [o["label"].split()[0] for o in q["options"]] == ["HUM351", "HUM352", "HUM353"]


def test_explicit_choices_for_a_broad_search_survive_the_default_picker():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "find_courses", "arguments": {"query": "INF45"}}]},
            {"calls": [{"name": "ask_question", "arguments": {
                "purpose": "clarify", "title": "Which course?", "options": [
                    {"label": "INF457 Cybersecurity Fundamentals"}, {"label": "INF458 Business Intelligence"}]}}]},
            {"text": "Choose a course."}))
        frames = run_turn(env, make_chat(db, env), text="Add an INF45 course")
        q = events(frames, "question")[0]
        assert [o["label"].split()[0] for o in q["options"]] == ["INF457", "INF458"]


def test_s25_a_turn_that_changed_the_plan_gets_no_clarify():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "find_courses", "arguments": {"query": "MAT"}}]},
            {"calls": [{"name": "edit_plan", "arguments": {"add": ["INF271"]}}]},
            {"text": "Добавил INF271."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="добавь INF271")
        assert "clarify" not in questions_of(frames)


def test_s03_an_unchosen_slot_makes_the_server_ask_for_the_elective():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted({"text": "Слот электива пуст, выбери его."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="собери расписание")
        q = events(frames, "question")[0]
        assert (q["purpose"], q["ref"]) == ("choose_elective", "INF3XX")


def test_s03_the_empty_slot_outranks_a_different_question_the_model_asked():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "get_alternatives", "arguments": {}}]},
            {"calls": [{"name": "ask_question", "arguments": {"purpose": "choose_alternative", "title": "Какой вариант?"}}]},
            {"text": "Выбери вариант."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text="собери расписание")
        assert questions_of(frames) == ["choose_elective"]


def test_a_filled_plan_gets_no_elective_question():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted({"text": "Слоты заполнены."}), language="ru")
        service = PlanService(db, env.account, env.loader, env.clock)
        from bytan.schemas import ChooseElectiveOp, SkipSlotOp

        service.apply("s5", [ChooseElectiveOp(slot="INF3XX", code="INF361"), SkipSlotOp(slot="HUM3XX")], "student", None, "setup")
        frames = run_turn(env, make_chat(db, env), text="как дела")
        assert questions_of(frames) == []


@pytest.mark.parametrize("text", [
    "давай посмотрим весну", "let's look at spring", "көктемді көрейік", "а что в следующем семестре?",
    "what about next semester", "покажи Весна",
])
def test_s27_another_term_always_gets_the_choose_term_question(text):
    with SessionLocal() as db:
        env = make_env(db, provider=scripted({"text": "Конечно."}), language="ru")
        frames = run_turn(env, make_chat(db, env), text=text)
        assert questions_of(frames) == ["choose_term"]


def test_s27_it_also_replaces_the_question_the_model_chose():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted(
            {"calls": [{"name": "ask_question", "arguments": {"purpose": "choose_elective", "ref": "INF3XX", "title": "Какой электив?"}}]},
            {"text": "Смотрим."}), language="ru")
        assert questions_of(run_turn(env, make_chat(db, env), text="давай посмотрим весну")) == ["choose_term"]


def test_s27_the_students_own_term_is_not_another_term():
    with SessionLocal() as db:
        env = make_env(db, provider=scripted({"text": "Это осенний семестр."}), language="ru")
        assert "choose_term" not in questions_of(run_turn(env, make_chat(db, env), text="давай посмотрим осень"))


def test_s27_the_router_without_a_model_asks_too(monkeypatch):
    from bytan.assistant import turn_v2
    from bytan.config import Settings

    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(openrouter_key=""))
    with SessionLocal() as db:
        env = make_env(db, provider=None, language="ru")
        assert questions_of(run_turn(env, make_chat(db, env), text="давай посмотрим весну")) == ["choose_term"]


def test_every_elective_option_in_the_question_says_whether_it_fits():
    from bytan.assistant import questions
    from bytan.schemas import ChooseElectiveOp, FreeDayPref, SetPreferencesOp, TimeInput
    from tests.assistant_v2 import make_ts

    with SessionLocal() as db:
        ts = make_ts(db, lang="ru")
        ts.set_view(ts.service.apply("s5", [ChooseElectiveOp(slot="INF3XX", code="INF361"), SetPreferencesOp(
            free_days=[FreeDayPref(day="fri", hard=True)], earliest_start=TimeInput(time="10:00", hard=True))],
            "student", None, "setup").view)
        metas = [o.meta for o in questions.build(ts, "choose_elective", "HUM3XX").options]
        assert all(any(w in m for w in ("встаёт", "пререквизиты не подтверждены")) for m in metas), metas
        assert any("сдвинуть" in m or "не встаёт" in m for m in metas), metas
