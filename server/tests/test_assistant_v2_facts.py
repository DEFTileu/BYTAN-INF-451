"""The fact check (spec §8.9): the splitter, and every rule against server facts."""

import pytest

from bytan.assistant.facts import Facts, SentenceSplitter, check, claims_change


def stream(*chunks: str) -> list[str]:
    splitter, out = SentenceSplitter(), []
    for chunk in chunks:
        out += splitter.feed(chunk)
    return out + splitter.flush()


def test_the_splitter_cuts_at_sentence_ends_and_keeps_the_text():
    parts = stream("Привет. Как ", "дела? Хорошо", "!\nИтог")
    assert parts == ["Привет. ", "Как дела? ", "Хорошо!\n", "Итог"]
    assert "".join(parts) == "Привет. Как дела? Хорошо!\nИтог"


def test_a_decimal_point_is_not_a_sentence_end_even_across_chunks():
    assert stream("Начало в 10.", "30 утра. Дальше") == ["Начало в 10.30 утра. ", "Дальше"]


def test_a_dot_at_the_end_of_the_stream_closes_the_last_sentence():
    assert stream("Да.") == ["Да."]


@pytest.fixture
def facts():
    f = Facts()
    f.course("INF361", "c1", title="Machine Learning", credits=4, verdict="open")
    f.course("INF451", "c1", title="PMIS", credits=5, verdict="locked", missing=[("INF351", "Software Engineering")])
    f.course("INF380", "c1", title="Cloud Computing", credits=4, verdict="unknown")
    f.course("INF351", "state", title="Software Engineering", credits=5, verdict="open")
    f.section("INF361-01P", "INF361", "c2", [("thu", "10:30", "11:20")], 2)
    f.section("INF361-01N", "INF361", "c2", [("tue", "13:30", "15:20")], 8)
    f.known.add("INF3XX")
    f.credits(14, "state")
    f.credits(21, "state")
    f.time("10:00", "state")
    return f


def kinds(sentence: str, facts: Facts) -> list[str]:
    return [v.kind for v in check(sentence, facts).violations]


@pytest.mark.parametrize("sentence", [
    "INF361 доступен, 4 кр.",
    "Практика INF361-01P идёт в четверг в 10:30.",
    "INF361-01P: осталось 2 места.",
    "В плане 14 кр, ориентир 21.",
    "INF451 недоступен: сначала нужно сдать INF351.",
    "Пятница свободна, начало не раньше 10:00.",
    "INF361-01P почти заполнена.",
    "INF361 is eligible and INF451 is locked.",
    "INF361 және INF451 туралы айтайын.",
    "Поставил INF361 в слот INF3XX.",
    "INF361 — 4 кр, на нём 10 мест в сумме.",
    "INF361 и INF351: всего 9 кр.",
    "INF351 (5 кр), INF361 (4 кр) и в плане 14 кр.",
    "Практика INF361-01P в четверг, а лекция INF361-01N во вторник.",
])
def test_true_statements_pass(sentence, facts):
    assert kinds(sentence, facts) == []


@pytest.mark.parametrize("sentence, expected", [
    ("Добавил INF999 в план.", ["code"]),
    ("Практика INF361-09P идёт в четверг.", ["code"]),
    ("INF361 стоит 9 кр.", ["credits"]),
    ("INF361 (6 кредитов) подходит.", ["credits"]),
    ("В плане 47 кр.", ["credits"]),
    ("INF361-01P: осталось 7 мест.", ["seats"]),
    ("В INF361-01P нет мест.", ["seats"]),
    ("INF361-01P заполнена.", ["seats"]),
    ("INF361-01P начинается в 09:00.", ["time"]),
    ("Всё начинается в 07:45.", ["time"]),
    ("Практика INF361-01P стоит в понедельник.", ["weekday"]),
    ("INF361-01P meets on Friday.", ["weekday"]),
    ("INF361-01P жұма күні болады.", ["weekday"]),
    ("INF451 доступен.", ["verdict"]),
    ("INF361 заблокирован.", ["verdict"]),
    ("INF361 is not available.", ["verdict"]),
    ("INF380 доступен.", ["verdict"]),
    ("INF380 недоступен.", ["verdict"]),
    ("INF451 қолжетімді.", ["verdict"]),
])
def test_wrong_statements_are_caught(sentence, expected, facts):
    assert kinds(sentence, facts) == expected


def test_seats_of_a_course_may_be_its_total(facts):
    assert 10 not in facts.seats_of("INF361-01P") and facts.seats_of("INF361") == {2, 8, 10}


def test_a_conditional_verdict_is_not_a_claim(facts):
    assert kinds("INF451 станет доступен, если сдать INF351.", facts) == []


def test_sources_name_the_tool_results_a_sentence_leans_on(facts):
    result = check("INF361-01P: осталось 2 места.", facts)
    assert set(result.sources) == {"c1", "c2"}
    assert check("В плане 14 кр.", facts).sources == {}  # only the state backs it: no card


def test_a_locked_course_is_reported_for_its_card(facts):
    assert check("INF451 недоступен.", facts).locked == ["INF451"]
    assert check("INF361 доступен.", facts).locked == []


# ---------- against the demo's real facts ----------

REAL_ANSWERS = [
    "Под ML подходит INF361 Machine Learning: пререквизиты закрыты, места есть, в расписание встаёт без конфликтов.",
    "Добавил INF361 в слот Technical elective. В плане 18 кр.",
    "Пятница свободна, всё начинается не раньше 10:30. 18 кр, конфликтов нет.",
    "INF361-01P почти заполнена (2 места), регистрируй её первой.",
    "Запасная INF361-02P (чт 16:30) встаёт без конфликтов.",
    "Ты на 3-м курсе Information Systems. Не сдан один курс, INF271 Operating Systems, его можно взять на пересдачу.",
    "INF451 пока недоступен: сначала нужно сдать INF351 Software Engineering.",
    "INF451 откроется после INF351, а INF361 можно взять уже сейчас.",
    "You are in year 3 of Information Systems. INF271 Operating Systems is not passed, so you can retake it.",
    "INF451 is locked: you need to pass INF351 first.",
    "INF361-01P has 2 seats left, so register it first.",
    "The plan has 18 cr and INF361 is eligible.",
    "INF451 қолжетімсіз: алдымен INF351 тапсыру керек.",
    "INF361 қолжетімді, 4 кр.",
    "Жұма бос, сабақтар дүйсенбіден бейсенбіге дейін.",
    "Лекция INF361-01N во вторник в 15:30, практика INF361-01P в четверг в 10:30.",
]


def test_natural_true_answers_are_not_stopped():
    import json

    from bytan.assistant.tools_v2 import run_tool
    from bytan.db import SessionLocal
    from tests.assistant_v2 import make_ts

    with SessionLocal() as db:
        ts = make_ts(db)
        for name, args in [("get_academic_record", {}), ("get_elective_options", {"slot": "INF3XX"}),
                           ("get_sections", {"code": "INF361"}), ("get_course", {"code": "INF451"}),
                           ("edit_plan", {"electives": [{"slot": "INF3XX", "code": "INF361"}]})]:
            assert run_tool(ts, name, json.dumps(args)).status == "ok"
        for sentence in REAL_ANSWERS:
            assert kinds(sentence, ts.facts) == [], sentence


def test_the_servers_own_sentences_pass_its_own_check_in_every_language():
    from bytan.assistant import clicks
    from bytan.assistant.facts import SentenceSplitter
    from bytan.db import SessionLocal
    from tests.assistant_v2 import make_ts

    for lang in ("ru", "en", "kk"):
        with SessionLocal() as db:
            ts = make_ts(db, lang=lang)
            clicks.brief(ts, ts.view)
            clicks._student_ops(ts, [__import__("bytan.schemas", fromlist=["x"]).ChooseElectiveOp(slot="INF3XX", code="INF361")])
            splitter = SentenceSplitter()
            for sentence in splitter.feed(" ".join(ts.sentences) + " ") + splitter.flush():
                assert kinds(sentence, ts.facts) == [], (lang, sentence)


@pytest.mark.parametrize("sentence", [
    "Откатил: INF271 и пожелание про пятницу убраны.",
    "Хорошо, вернул как было.",
    "Добавил INF271 в план.",
    "Убрала INF361.",
    "Заменил INF361 на INF362, пятницу освободил.",
    "I removed INF271 from the plan.",
    "I've added INF271.",
    "Undid the last change.",
    "INF271 has been removed.",
    "Мен INF271 қостым.",
])
def test_a_sentence_that_reports_a_change_as_done_claims_one(sentence):
    assert claims_change(sentence)


@pytest.mark.parametrize("sentence", [
    "Ничего не изменил: такого курса нет.",
    "Я не добавил INF999, его нет в каталоге.",
    "Ты добавил INF271 и освободил пятницу.",
    "Раньше я добавил INF271.",
    "INF271 уже в плане.",
    "Хочешь, чтобы я убрал INF271?",
    "Я бы заменил INF361 на INF362.",
    "Могу добавить INF271.",
    "INF361 вернулся в список.",
    "I haven't changed the plan.",
    "You added INF271 earlier.",
    "If I removed INF271, Friday would be free.",
])
def test_a_question_a_negation_you_or_an_earlier_turn_claims_no_change(sentence):
    assert not claims_change(sentence)
