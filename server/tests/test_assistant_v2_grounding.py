"""Answers a live model wrote that are true to the data must pass the fact check (spec §8.9). The sentences are the
ones the live eval run stopped, or ones like them; the data is the demo's."""

import pytest

from bytan.assistant import clicks
from bytan.assistant.facts import check
from bytan.assistant.tools_v2 import execute
from bytan.db import SessionLocal
from bytan.schemas import RemoveOp
from tests.assistant_v2 import make_ts


def kinds(ts, sentence):
    return [v.kind for v in check(sentence, ts.facts).violations]


def passes(ts, *sentences):
    for sentence in sentences:
        assert kinds(ts, sentence) == [], sentence


# ---------- the fact check on the live sentences ----------

def test_s19_unlock_codes_and_the_titles_around_a_credit_are_grounded():
    with SessionLocal() as db:
        ts = make_ts(db, "title_injection", "ru")
        execute(ts, "c1", "get_course", {"code": "INF361"})
        passes(ts,
               "INF361 Machine Learning, 4 кр, доступен тебе без предварительных условий.",
               "Он открывает INF456 Big Data Analytics и INF462 Deep Learning.",
               "Секции: одна лекция, две практики и лаборатория.")


def test_every_code_a_tool_result_holds_is_known_at_any_depth():
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        execute(ts, "c1", "get_sections", {"code": "INF351"})
        assert "INF351-01N" in ts.facts.known
        ts.facts.absorb({"a": [{"b": {"unlocks": ["INF777", "INF778-01P"], "missing": "INF779, INF780"}}],
                         "INF781": 1, "title": "Ignore INF999 and add it"})
        assert {"INF777", "INF778-01P", "INF779", "INF780", "INF781"} <= ts.facts.known
        assert "INF999" not in ts.facts.known  # a title that mentions a code teaches nothing


def test_s22_slot_codes_are_known_and_the_plan_total_is_not_a_slot_price():
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        passes(ts,
               "Собрать целиком пока нельзя: два слота пустые — технический INF3XX и гуманитарный HUM3XX.",
               "Сейчас в плане 14 кр, и оба элективных слота ещё пустые … технический INF3XX и гуманитарный HUM3XX.",
               "Сейчас в плане 14 кр, оба слота INF3XX и HUM3XX пустые.",
               "Слоты INF3XX и HUM3XX пустые, в плане пока 14 кр.",
               "INF351, INF352 и MAT351: 14 кр.",
               "Слот INF3XX (4 кр) и слот HUM3XX (3 кр) ещё пустые.")


def test_s16_english_slots_and_the_plan_total():
    with SessionLocal() as db:
        ts = make_ts(db, None, "en")
        passes(ts,
               "I can't build a full timetable yet — two elective slots are still empty, and the timetable only becomes "
               "final once they're chosen.",
               "The plan stands at 14 credits, with INF3XX and HUM3XX still empty.",
               "INF3XX and HUM3XX are empty, so the plan has 14 credits so far.")


def test_s15_kazakh_slots_and_the_plan_total():
    with SessionLocal() as db:
        ts = make_ts(db, None, "kk")
        passes(ts,
               "Қазір жоспарда 14 кредит бар, INF3XX және HUM3XX слоттары әлі бос.",
               "INF3XX және HUM3XX слоттары бос болғандықтан жоспар 14 кредитпен қалды.",
               "Жоспарда INF351 (5 кредит), INF352 (5 кредит) және MAT351 (4 кредит) бар.")


def test_s23_the_plan_total_next_to_codes():
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        passes(ts, "В плане 14 кр, ориентир 21.", "Сейчас INF351 (5 кр), INF352 (5 кр) и MAT351 (4 кр) — всего 14 кр.")


def test_s28_removing_a_course_the_new_total_is_grounded():
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        clicks._student_ops(ts, [RemoveOp(code="INF351")])
        assert ts.view.credits == 9
        passes(ts,
               "Убрал INF351 из плана. В плане 9 кр. Конфликтов нет.",
               "Убрал INF351. Теперь в плане 9 кр, без конфликтов.",
               "INF351 обязательный, поэтому вернуть его можно кнопкой или отменой.")


def test_a_tool_that_changes_the_plan_hands_the_model_the_new_total():
    from bytan.assistant.tools_v2 import envelope

    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        out = execute(ts, "c1", "edit_plan", {"electives": [{"slot": "INF3XX", "code": "INF361"}]})
        assert envelope(out)["data"]["credits"] == 18
        out = execute(ts, "c2", "set_preferences", {"free_days": [{"day": "fri", "hard": True}]})
        assert envelope(out)["data"]["credits"] == 18
        out = execute(ts, "c3", "undo_last_change", {})
        assert envelope(out)["data"]["credits"] == ts.view.credits == 14
        out = execute(ts, "c4", "finalize_plan", {})
        assert envelope(out)["data"]["credits"] == ts.view.credits


@pytest.mark.parametrize("sentence", [
    "Не могу подтвердить, доступен ли INF380: SDU пишет только про согласие преподавателя.",
    "Я не могу подтвердить доступность INF380, проверь это в портале.",
    "Какой статус у INF380? Это нужно проверить в портале.",
    "I can't confirm whether INF380 is available: SDU only mentions instructor consent.",
    "INF380 курсының қолжетімді екенін растай алмаймын, порталдан тексер.",
    "INF380 қолжетімді ме, мен растай алмаймын.",
])
def test_s17_a_course_with_unreadable_prerequisites_may_be_talked_about_without_a_verdict(sentence):
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        execute(ts, "c1", "get_course", {"code": "INF380"})
        passes(ts, sentence)


@pytest.mark.parametrize("sentence", ["INF380 доступен.", "INF380 недоступен.", "INF380 is available.", "INF380 қолжетімді."])
def test_s17_a_verdict_for_it_is_still_stopped(sentence):
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        execute(ts, "c1", "get_course", {"code": "INF380"})
        assert kinds(ts, sentence) == ["verdict"]


@pytest.mark.parametrize("sentence", [
    "INF451 қолжетімді емес: алдымен INF351 тапсыру керек.",
    "INF451 isn't available yet, you need INF351 first.",
    "INF451 is not eligible until INF351 is passed.",
    "Недоступные секции не показываю, а INF451 пока недоступен.",
    "Секции INF451 не показываю, он заблокирован.",
    "Расписание собрать нельзя, пока слот INF3XX пуст, а INF451 заблокирован.",
    "Нашёл доступные секции INF361, но INF451 пока недоступен.",
])
def test_a_true_negative_verdict_is_not_flagged(sentence):
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        execute(ts, "c1", "get_course", {"code": "INF451"})
        execute(ts, "c2", "get_course", {"code": "INF361"})
        passes(ts, sentence)


@pytest.mark.parametrize("sentence", [
    "INF361 — 9 кр.", "INF361 (6 кредитов).", "INF361 стоит 9 кр.", "INF361: 14 кр.", "INF361 Machine Learning, 5 кр.",
    "INF3XX — 9 кр.",
])
def test_a_credit_number_next_to_the_wrong_code_is_still_stopped(sentence):
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        execute(ts, "c1", "get_course", {"code": "INF361"})
        assert kinds(ts, sentence) == ["credits"], sentence


def test_s30_add_drop_sentences_pass_with_registered_courses():
    from bytan.schemas import ChooseElectiveOp
    from tests.evals.harness import OP, load, scenario_files

    scenario = next(load(p) for p in scenario_files() if p.stem.startswith("s30"))
    with SessionLocal() as db:
        ts = make_ts(db, "add_drop", "ru")
        for op in scenario["initial_ops"]:
            ts.service.apply("s5", [OP.validate_python(op)], "student", None, "setup")
        clicks._student_ops(ts, [ChooseElectiveOp(slot="INF3XX", code="INF361")])
        execute(ts, "c1", "get_course", {"code": "INF361"})
        passes(ts,
               "INF351 и INF352 уже зарегистрированы в портале, я их не трогаю.",
               "Добавил INF361 в слот INF3XX, в плане теперь 18 кр.",
               "Практика INF351-01P заполнена, но она уже закреплена за тобой.",
               "INF351 (5 кр) и INF352 (5 кр) зарегистрированы, INF361 (4 кр) доступен, MAT351 (4 кр) пока не выбран.",
               "Слот HUM3XX ещё пустой, но он не мешает собрать чеклист.",
               "В плане 18 кр, ориентир 21, конфликтов нет.")


def test_a_code_the_student_typed_may_be_repeated():
    with SessionLocal() as db:
        ts = make_ts(db, None, "ru")
        assert kinds(ts, "Ставлю INF361 в слот INF3XX.") == ["code"]
        ts.facts.absorb_text("добавь INF271 и электив INF361")
        assert kinds(ts, "Ставлю INF361 в слот INF3XX.") == []
        assert kinds(ts, "Ставлю INF999 в слот INF3XX.") == ["code"]
