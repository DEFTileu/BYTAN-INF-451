"""The fact check (spec §8.9): the splitter, and every rule against server facts."""

import pytest

from bytan.assistant.facts import Facts, SentenceSplitter, check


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


def test_a_conditional_verdict_is_not_a_claim(facts):
    assert kinds("INF451 станет доступен, если сдать INF351.", facts) == []


def test_sources_name_the_tool_results_a_sentence_leans_on(facts):
    result = check("INF361-01P: осталось 2 места.", facts)
    assert set(result.sources) == {"c1", "c2"}
    assert check("В плане 14 кр.", facts).sources == {}  # only the state backs it: no card


def test_a_locked_course_is_reported_for_its_card(facts):
    assert check("INF451 недоступен.", facts).locked == ["INF451"]
    assert check("INF361 доступен.", facts).locked == []
