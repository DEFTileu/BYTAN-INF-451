"""The offline router is a fallback, so it works from an allow-list: a clause is acted on only when every word of it is
a phrase the router knows ("не позже 14", "не раньше 10", "пораньше", the router's own card labels) or a filler word.
Anything else (a negation, a question, a bare "до"/"после", "после обеда") is left to the older branches. A missed phrase
is fine; a wrong stored limit is not. Every phrase runs on a fresh plan. Also the tool's hardness and dropped windows."""

import pytest

from bytan.assistant import fallback_v2, templates, turn_v2
from bytan.assistant.tools_v2 import run_tool
from bytan.config import Settings
from bytan.db import SessionLocal
from tests.assistant_v2 import make_ts


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(openrouter_key=""))


@pytest.fixture
def ts():
    with SessionLocal() as db:
        yield make_ts(db, lang="ru")


def windows(ts):
    return {w.day: (w.earliest_start, w.latest_end, w.hard, w.bias) for w in ts.view.preferences.day_windows}


def nothing_stored(ts):
    prefs = ts.view.preferences
    return (not prefs.day_windows and prefs.earliest_start is None and prefs.latest_end is None
            and ts.version == ts.version_start)


# ---------- the allow-list: what the router will not read ----------

@pytest.mark.parametrize("text", [
    # a bare до / после / before / after is never a bound
    "в пятницу до 14", "в пятницу после 14", "в пятницу до 14:00", "friday before 14:00", "friday after 14:00",
    "в пятницу до 12:00 и пораньше", "в понедельник после 10",
    # a negation or a wish about the classes themselves
    "в пятницу ничего после 14", "в пятницу никаких пар после 14:00", "в пятницу не хочу пар после 15",
    "friday nothing after 14:00", "в пятницу не хочу пар до 10", "в пятницу не ставь пары до 10",
    # "раньше" / "earlier" that is not a wish for earlier classes
    "в пятницу не раньше обеда", "в пятницу не позже обеда", "Friday not too early", "Friday not earlier please",
    "friday not later", "жұма ерте емес", "жұма кеш емес", "в понедельник не надо раньше", "monday not so early",
    "monday not that early", "monday not very early", "в понедельник раньше у меня было 3 пары",
    "в понедельник раньше начинались пары", "в понедельник раньше", "в пятницу нет пар пораньше",
    # questions and requests to look something up
    "хочу посмотреть расписание до 14:00", "хочу узнать расписание INF351 до 14:00",
    "какие секции INF 351 есть в пятницу после 15:00?", "which friday sections start after 15:00?",
    "можно ли в пятницу до 14:00 закончить?", "можно ли в пятницу не позже 14:00?", "can I have friday not later than 14:00?",
    "хочу в пятницу не позже 14:00 для INF351", "check friday by 14:00",
])
def test_what_the_allow_list_does_not_name_stores_nothing(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text", [
    "в пятницу не позже 14, лучше пораньше",  # which of the two does "лучше" soften?
    "желательно в пятницу не позже 14, в понедельник не позже 12",
    "в пятницу не позже 14, желательно пораньше",
])
def test_a_softener_beside_a_bound_and_a_second_wish_is_not_guessed(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


def test_a_softener_with_one_plain_bound_makes_it_soft(ts):
    fallback_v2.run(ts, "желательно во вторник не позже 15")
    assert windows(ts) == {"tue": (None, "15:00", False, None)}


# ---------- B1: a number is a time only when it is one ----------

@pytest.mark.parametrize("text", [
    "на пятницу не позже 3 пар", "в понедельник не позже 2 окон", "в пятницу не позже 3 часов", "friday by 3 classes",
    "monday not later than 2 gaps", "в пятницу не раньше 3 пар", "в пятницу не позже 3-х пар", "в пятницу не позже 6:00",
    "в пятницу не позже 23:00", "в пятницу не раньше 6", "в пятницу не позже 22:30", "в пятницу не позже 12 числа",
    "в пятницу не позже 2 часов ночи", "friday by 12 am", "в пятницу не позже 12 ночи",
    # an end earlier than 12:00 is not stored from free text
    "в пятницу не позже 7", "в пятницу не позже 11:00", "в пятницу не позже 8 утра",
    "Friday by 14 am", "Friday by 14:00 pm", "Friday by 14:60",
])
def test_a_count_a_unit_or_an_hour_nobody_plans_classes_around_is_never_stored_as_a_time(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text, expected", [
    ("в пятницу не позже 2 часов дня", (None, "14:00", True, None)),
    ("в пятницу не позже 8 вечера", (None, "20:00", True, None)),
    ("friday by 2pm", (None, "14:00", True, None)),
    ("friday by 12 pm", (None, "12:00", True, None)),
    ("в пятницу не позже 12", (None, "12:00", True, None)),
    ("в пятницу не позже 22:00", (None, "22:00", True, None)),
    ("в пятницу к 14 закончить", (None, "14:00", True, None)),
    ("в пятницу к 14:00 освободиться", (None, "14:00", True, None)),
    ("в пятницу не позднее 14", (None, "14:00", True, None)),
    ("friday no later than 14:00", (None, "14:00", True, None)),
    ("в пятницу не раньше 7:00", ("07:00", None, True, None)),
])
def test_a_clear_time_of_day_is_read_as_one(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": expected}


# ---------- B2: Kazakh endings ----------

@pytest.mark.parametrize("text, expected", [
    ("жұма 10-нан ерте емес", ("10:00", None, True, None)),
    ("жұма 9-дан ерте емес", ("09:00", None, True, None)),
    ("жұма 11-ден ерте емес", ("11:00", None, True, None)),
    ("жұма 8-ден ерте емес", ("08:00", None, True, None)),
    ("жұма 10:30-дан ерте емес", ("10:30", None, True, None)),
])
def test_the_kazakh_start_forms_are_read_with_their_case_endings(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": expected}


@pytest.mark.parametrize("text", ["жұма 14-ке дейін", "жұмада 14-ке дейін", "жұма 14:00-ге дейін", "дүйсенбі 15-ке дейін",
                                  "жұма 17-ге дейін"])
def test_the_kazakh_bare_end_form_is_a_card_label_only_never_free_text(ts, text):
    fallback_v2.run(ts, text)  # like "в пятницу до 14": a bare "до" is not an end bound
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text", ["в пятницу не раньше 10", "Friday not earlier than 10", "Friday no earlier than 10",
                                  "жұма 10-нан ерте емес"])
def test_a_not_earlier_than_10_is_a_start_bound_not_a_bias_in_every_language(ts, text):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": ("10:00", None, True, None)}


@pytest.mark.parametrize("text, expected", [
    ("в понедельник пораньше", (None, None, False, "early")),
    ("early on Monday", (None, None, False, "early")),
    ("в понедельник как можно раньше", (None, None, False, "early")),
    ("monday as early as possible", (None, None, False, "early")),
    ("в среду попозже", (None, None, False, "late")),
    ("later on Wednesday", (None, None, False, "late")),
    ("жұма мүмкін болғанша ерте", (None, None, False, "early")),
])
def test_the_bias_phrases_the_router_knows(ts, text, expected):
    fallback_v2.run(ts, text)
    assert list(windows(ts).values()) == [expected]


# ---------- B3: each time belongs to the day of its own clause ----------

@pytest.mark.parametrize("text, expected", [
    ("в понедельник не позже 14, в пятницу не раньше 10",
     {"mon": (None, "14:00", True, None), "fri": ("10:00", None, True, None)}),
    ("в понедельник не позже 12 а в среду не позже 16", {"mon": (None, "12:00", True, None), "wed": (None, "16:00", True, None)}),
    ("пн не позже 14:00 и пт не раньше 10:00", {"mon": (None, "14:00", True, None), "fri": ("10:00", None, True, None)}),
    ("Monday by 12:00, Friday not earlier than 10:00", {"mon": (None, "12:00", True, None), "fri": ("10:00", None, True, None)}),
    ("в понедельник пораньше, в пятницу не позже 14", {"mon": (None, None, False, "early"), "fri": (None, "14:00", True, None)}),
    ("в понедельник, среду и пятницу не позже 16:00", {d: (None, "16:00", True, None) for d in ("mon", "wed", "fri")}),
    ("в понедельник и среду не позже 16:00", {d: (None, "16:00", True, None) for d in ("mon", "wed")}),
    ("пн и ср не позже 16 и не раньше 10", {d: ("10:00", "16:00", True, None) for d in ("mon", "wed")}),
    # the day's own clause keeps its time and the other day gets its own wish
    ("в понедельник не позднее 14, а в пятницу пораньше", {"mon": (None, "14:00", True, None), "fri": (None, None, False, "early")}),
    ("on monday i'd like no later than 14 and on friday earlier",
     {"mon": (None, "14:00", True, None), "fri": (None, None, False, "early")}),
    ("в понедельник к 14 закончить, а в пятницу пораньше", {"mon": (None, "14:00", True, None), "fri": (None, None, False, "early")}),
])
def test_each_time_is_bound_to_the_day_of_its_own_clause(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == expected
    assert ts.view.preferences.earliest_start is None and ts.view.preferences.latest_end is None


@pytest.mark.parametrize("text", [
    "в пятницу после обеда, а в понедельник до 12", "в понедельник до обеда, а в пятницу после 10",
    "в понедельник не позже 14, в пятницу",  # Friday is named with no wish of its own
    "хочу, в пятницу не позже 14",  # a day's clause holds a wish word of its own
    "в понедельник не позже 12, в понедельник не позже 16",  # the same day told two different things
])
def test_a_clause_the_router_cannot_read_stops_the_whole_message(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


def test_a_time_that_no_one_day_owns_is_asked_not_stored(ts):
    fallback_v2.run(ts, "не позже 14:00, в пятницу и понедельник")
    q = ts.question
    assert q is not None and q.purpose == "clarify" and q.title == templates.t("ru", "q_win_day")
    assert [o.label for o in q.options] == ["Пятница: до 14:00", "Понедельник: до 14:00"]
    assert nothing_stored(ts)


@pytest.mark.parametrize("text", ["и Понедельник можно по раньше чтобы дальше на работу", "Monday earlier so I can go to work"])
def test_an_earlier_with_a_reason_is_asked_not_guessed(ts, text):
    fallback_v2.run(ts, text)
    assert ts.question is not None and ts.question.purpose == "clarify" and len(ts.question.options) == 3
    assert nothing_stored(ts)


# ---------- the router's own card labels come back whole ----------

@pytest.mark.parametrize("lang", ["ru", "en", "kk"])
@pytest.mark.parametrize("day", list(templates.DAYS_FULL["ru"]))
def test_every_label_the_router_offers_is_read_back_on_a_fresh_plan(lang, day):
    for key, time in (("o_win_until", "14:00"), ("o_win_from", "10:00"), ("o_win_early", None), ("o_win_late", None)):
        label = templates.t(lang, key, day=templates.day_name(lang, day).capitalize(), time=time)
        for text in (label, f"The student chose: {label}", label.upper()):
            with SessionLocal() as db:
                one = make_ts(db, lang=lang)
                fallback_v2.run(one, text)
                got = windows(one)
                assert list(got) == [day], (text, got)
                want = {"o_win_until": (None, "14:00", True, None), "o_win_from": ("10:00", None, True, None),
                        "o_win_early": (None, None, False, "early"), "o_win_late": (None, None, False, "late")}[key]
                assert got[day] == want, text


@pytest.mark.parametrize("text", ["Понедельник: до 14:00 и ничего после", "Понедельник: до 06:00", "Понедельник: до 14:00 INF351",
                                  "пожалуйста Понедельник: до 14:00"])
def test_a_label_with_anything_added_or_a_time_out_of_range_is_not_a_label(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), text


# ---------- R2: everyday phrases are left to the older branches ----------

@pytest.mark.parametrize("text", [
    "покажи расписание как раньше", "верни как было раньше", "покажи timetable from earlier",
    "show the timetable as it was earlier", "пары раньше были лучше", "покажи расписание на понедельник пораньше",
])
def test_a_request_to_look_back_or_show_is_not_a_window(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts) and (ts.question is None or ts.question.purpose != "clarify"), text


def test_show_the_timetable_still_reaches_its_own_branch(ts):
    fallback_v2.run(ts, "покажи расписание как раньше")
    assert ts.ui == "show_timetable"


def test_a_time_for_every_day_is_the_plan_wide_end_and_asks_nothing(ts):
    fallback_v2.run(ts, "хочу чтобы пары заканчивались не позже 14:00")
    prefs = ts.view.preferences
    assert (prefs.latest_end.time, prefs.latest_end.hard) == ("14:00", True) and not prefs.day_windows
    assert ts.question is None or ts.question.purpose != "clarify"


@pytest.mark.parametrize("text", ["не позже 14:00", "заканчивались не позже 14:00", "хочу не позже 14:00",
                                  "хочу чтобы пары заканчивались до 14:00", "хочу чтобы пары заканчивались после 14:00"])
def test_a_time_for_every_day_needs_a_verb_of_wanting_talk_of_classes_and_a_known_bound_word(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), text


def test_an_earlier_for_every_day_still_asks_which_day(ts):
    fallback_v2.run(ts, "хочу чтобы пары заканчивались пораньше")
    assert ts.question is not None and ts.question.title == templates.t("ru", "q_win_day") and nothing_stored(ts)


# ---------- the plan-wide start of the older branch ----------

def test_a_start_time_for_every_day_is_still_the_plan_wide_start(ts):
    fallback_v2.run(ts, "не раньше 10")
    assert ts.view.preferences.earliest_start.time == "10:00" and not ts.view.preferences.day_windows


def test_a_polite_plan_wide_start_can_still_be_a_soft_preference(ts):
    fallback_v2.run(ts, "Please start classes not before 10 if possible")
    start = ts.view.preferences.earliest_start
    assert (start.time, start.hard) == ("10:00", False)


@pytest.mark.parametrize("text", [
    "Could you check if classes start not before 10?",
    "Check if classes start not before 10",
    "Is it possible to start not before 10",
    "not before 14 am",
    "not before 10:",
    "not before 10:7",
    "not before 10:60",
])
def test_plan_wide_start_does_not_bypass_the_clock_or_read_only_guards(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts)


@pytest.mark.parametrize("text", [
    "Add INF271 and Friday by 14:00",
    "Clear the latest end and add INF271",
    "Delete INF271 and keep Friday free",
    "Friday by 14 am and add INF271",
    "Friday before 14:00 and add INF271",
    "қос INF271 және жұма 14:00-ге дейін",
    "Monday earlier for work, Friday by 14:00",
    "Monday earlier for work Friday by 14:00",
    "Friday by 14:00, Monday earlier for work",
    "Preferably Monday Friday by 14:00",
    "Preferably Monday, Friday by 14:00",
])
def test_unrepresentable_mixed_wishes_ask_for_restatement_before_any_write(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts)
    assert ts.question is None
    assert ts.sentences == [templates.t(ts.lang, "q_win_restate")]


def test_a_named_day_is_never_turned_into_a_plan_wide_start(ts):
    fallback_v2.run(ts, "в пятницу не раньше 10, а в понедельник ничего")
    assert nothing_stored(ts)


def test_a_hypothetical_course_edit_leaves_the_plan_unchanged(ts):
    fallback_v2.run(ts, "What would happen if I add INF271 and Friday ends at 14:00?")
    assert nothing_stored(ts)


def test_clearing_all_wishes_clears_the_day_windows_too(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}, {"day": "fri", "latest_end": "14:00"}]})
    assert windows(ts)
    fallback_v2.run(ts, "clear all wishes")
    assert windows(ts) == {}


# ---------- S3: the hardness a window gets when the model leaves it out ----------

def test_a_window_with_a_time_is_hard_when_hard_is_left_out_and_a_bias_alone_is_soft(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00"}, {"day": "tue", "bias": "early"},
                                                     {"day": "wed", "latest_end": "15:00", "hard": False}]})
    assert windows(ts) == {"mon": (None, "14:00", True, None), "tue": (None, None, False, "early"),
                           "wed": (None, "15:00", False, None)}


def test_a_bias_given_alone_keeps_the_hardness_of_the_day_it_is_added_to(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00"}]})
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}]})
    assert windows(ts) == {"mon": (None, "14:00", True, "early")}


def test_the_tool_and_the_prompt_agree_on_hardness():
    from bytan.assistant.tools_v2 import DayWindowIn

    description = DayWindowIn.model_fields["hard"].description
    assert "a window with a time is hard" in description and "bias-only window is soft" in description
    assert "A window with a time is hard unless the" in turn_v2.SYSTEM_PROMPT and "only a bias is soft" in turn_v2.SYSTEM_PROMPT


# ---------- S4: the result names the windows a change dropped ----------

def test_effective_names_the_days_a_replacing_list_dropped(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}, {"day": "fri", "bias": "late"}]})
    out = run_tool(ts, "set_preferences", {"clear": ["day_windows"], "day_windows": [{"day": "tue", "bias": "late"}]})
    assert "day windows dropped: mon, fri" in out.data["effective"] and "tue only" in out.data["effective"]


def test_effective_names_the_days_cleared_without_a_new_list(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}, {"day": "fri", "bias": "late"}]})
    out = run_tool(ts, "set_preferences", {"clear": ["day_windows"]})
    assert out.data["effective"].endswith("day windows dropped: mon, fri")


def test_a_change_that_drops_nothing_says_nothing_about_dropped_windows(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}]})
    out = run_tool(ts, "set_preferences", {"day_windows": [{"day": "fri", "bias": "late"}]})
    assert "dropped" not in out.data["effective"]


# ---------- third review ----------

@pytest.mark.parametrize("text", ["Понедельник: до 10:00", "понедельник: до 08:00", "The student chose: Пятница: до 07:00",
                                  "Жұма: 08:00-ге дейін", "Friday: by 11:00", "Понедельник: до 11:59"])
def test_a_typed_label_with_an_end_before_noon_is_never_stored(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text", [
    "would friday by 14 work", "would friday by 2pm work for me", "can friday by 14 work", "could monday not later than 15 work",
    "if friday by 14", "friday by 14 possible", "friday by 14 if", "can friday by 14",
])
def test_a_modal_or_a_lone_if_is_no_filler_for_a_bound_clause(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text, expected", [
    ("friday by 14 if possible", (None, "14:00", False, None)),
    ("if you can friday by 14", (None, "14:00", False, None)),
    ("в пятницу не позже 14 по возможности", (None, "14:00", False, None)),
    ("i would like friday by 14", (None, "14:00", True, None)),
])
def test_a_softener_is_a_whole_phrase_that_softens_its_one_bound(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": expected}


def test_the_word_work_alone_is_no_reason_for_a_question(ts):
    fallback_v2.run(ts, "monday earlier work")
    assert nothing_stored(ts) and (ts.question is None or ts.question.purpose != "clarify")


@pytest.mark.parametrize("text", ["в пятницу не позже 12 вечера", "в пятницу не позже 12 утра", "friday by 12 am"])
def test_twelve_in_the_evening_the_morning_or_at_night_is_not_noon(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), text


@pytest.mark.parametrize("text", ["в пятницу, но в понедельник не позже 14", "в пятницу а в понедельник не позже 14",
                                  "в пятницу, а в понедельник не позже 14", "friday but monday by 14"])
def test_a_bare_day_before_a_contrast_takes_nothing_so_nothing_is_stored(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text", ["в пятницу и в понедельник не позже 14", "friday and monday by 14", "в пятницу, в понедельник не позже 14"])
def test_a_bare_day_before_and_or_a_comma_still_shares_the_next_limit(ts, text):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": (None, "14:00", True, None), "mon": (None, "14:00", True, None)}


@pytest.mark.parametrize("text", ["в пятницу не позже 14 в понедельник не раньше 10", "friday by 14 monday not earlier than 10",
                                  "в пятницу не позже 14 в понедельник пораньше"])
def test_a_clause_with_two_kinds_of_wish_and_two_days_is_not_asked_with_an_option_that_drops_one(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts) and (ts.question is None or ts.question.purpose != "clarify"), text
