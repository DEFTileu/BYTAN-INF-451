"""The offline router is a fallback, so it is conservative: it acts only on explicit patterns, binds each time to the
day of its own clause, and when unsure it asks or leaves the message to the older branches. A missed phrase is fine;
a wrong stored limit is not. Also what the tool says about hardness and about the windows a change dropped."""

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
    return not prefs.day_windows and prefs.earliest_start is None and prefs.latest_end is None


# ---------- B1: a number is a time only when it is one ----------

@pytest.mark.parametrize("text", [
    "на пятницу до 3 пар", "в понедельник до 2 окон", "в пятницу до 3 часов", "в пятницу не позже 2 часов",
    "friday by 3 classes", "monday not later than 2 gaps", "в пятницу не раньше 3 пар", "в пятницу до 3-х пар",
    "в пятницу до 6:00", "в пятницу до 23:00", "в пятницу не раньше 6", "в пятницу до 22:30", "в пятницу до 12 числа",
    "в пятницу не позже 2 часов ночи",
])
def test_a_count_a_unit_or_an_hour_nobody_plans_classes_around_is_never_stored_as_a_time(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text, expected", [
    ("в пятницу не позже 2 часов дня", (None, "14:00", True, None)),
    ("в пятницу не позже 8 вечера", (None, "20:00", True, None)),
    ("friday by 2pm", (None, "14:00", True, None)),
    ("в пятницу до 12", (None, "12:00", True, None)),
    ("в пятницу до 7:00", (None, "07:00", True, None)),
    ("в пятницу до 22:00", (None, "22:00", True, None)),
])
def test_a_clear_time_of_day_is_read_as_one(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": expected}


# ---------- B2: a negated "earlier" is not a bias; Kazakh endings ----------

@pytest.mark.parametrize("text", [
    "в пятницу не раньше обеда", "в пятницу не позже обеда", "Friday not too early", "Friday not earlier please",
    "friday not later", "в пятницу не слишком рано, не раньше", "жұма ерте емес", "жұма кеш емес",
])
def test_not_earlier_and_not_later_are_never_read_as_a_bias(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts), (text, windows(ts))


@pytest.mark.parametrize("text, expected", [
    ("жұма 10-нан ерте емес", ("10:00", None, True, None)),
    ("жұма 9-дан ерте емес", ("09:00", None, True, None)),
    ("жұма 11-ден ерте емес", ("11:00", None, True, None)),
    ("жұма 8-ден ерте емес", ("08:00", None, True, None)),
    ("жұма 10:30-дан ерте емес", ("10:30", None, True, None)),
    ("жұма 14-ке дейін", (None, "14:00", True, None)),
    ("жұма 14:00-ге дейін", (None, "14:00", True, None)),
    ("жұма 15-ке дейін", (None, "15:00", True, None)),
    ("жұма 12-ге дейін", (None, "12:00", True, None)),
    ("жұма 17-ге дейін", (None, "17:00", True, None)),
])
def test_the_kazakh_start_and_end_forms_are_read_with_their_case_endings(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == {"fri": expected}


def test_a_not_earlier_than_10_is_a_start_bound_not_a_bias_in_every_language(ts):
    for text in ("в пятницу не раньше 10", "Friday not earlier than 10", "жұма 10-нан ерте емес"):
        fallback_v2.run(ts, text)
        assert windows(ts) == {"fri": ("10:00", None, True, None)}, text


# ---------- B3: each time belongs to the day of its own clause ----------

@pytest.mark.parametrize("text, expected", [
    ("в понедельник не позже 14, в пятницу не раньше 10",
     {"mon": (None, "14:00", True, None), "fri": ("10:00", None, True, None)}),
    ("в понедельник до 12 а в среду до 16", {"mon": (None, "12:00", True, None), "wed": (None, "16:00", True, None)}),
    ("пн не позже 14:00 и пт не раньше 10:00", {"mon": (None, "14:00", True, None), "fri": ("10:00", None, True, None)}),
    ("Monday by 12:00, Friday not before 10:00", {"mon": (None, "12:00", True, None), "fri": ("10:00", None, True, None)}),
    ("в понедельник пораньше, в пятницу не позже 14", {"mon": (None, None, False, "early"), "fri": (None, "14:00", True, None)}),
    ("в понедельник, среду и пятницу не позже 16:00", {d: (None, "16:00", True, None) for d in ("mon", "wed", "fri")}),
    ("в понедельник и среду не позже 16:00", {d: (None, "16:00", True, None) for d in ("mon", "wed")}),
    ("пн и ср не позже 16 и не раньше 10", {d: ("10:00", "16:00", True, None) for d in ("mon", "wed")}),
])
def test_each_time_is_bound_to_the_day_of_its_own_clause(ts, text, expected):
    fallback_v2.run(ts, text)
    assert windows(ts) == expected


def test_a_time_that_no_one_day_owns_is_asked_not_stored(ts):
    fallback_v2.run(ts, "до 14:00, в пятницу и понедельник")
    q = ts.question
    assert q is not None and q.purpose == "clarify" and q.title == templates.t("ru", "q_win_day")
    assert [o.label for o in q.options] == ["Пятница: до 14:00", "Понедельник: до 14:00"]
    assert nothing_stored(ts)


def test_the_same_day_told_two_different_times_is_not_stored(ts):
    fallback_v2.run(ts, "в понедельник до 12, в понедельник до 16")
    assert nothing_stored(ts)


# ---------- R2: everyday phrases are left to the older branches ----------

@pytest.mark.parametrize("text", [
    "покажи расписание как раньше", "верни как было раньше", "покажи timetable from earlier",
    "show the timetable as it was earlier", "пары раньше были лучше", "покажи расписание на понедельник пораньше",
])
def test_a_request_to_look_back_or_show_is_not_a_window(ts, text):
    fallback_v2.run(ts, text)
    assert nothing_stored(ts) and (ts.question is None or ts.question.purpose != "clarify"), text  # the old branches answer


def test_show_the_timetable_still_reaches_its_own_branch(ts):
    fallback_v2.run(ts, "покажи расписание как раньше")
    assert ts.ui == "show_timetable"


def test_a_time_for_every_day_is_the_plan_wide_end_and_asks_nothing(ts):
    fallback_v2.run(ts, "хочу чтобы пары заканчивались до 14:00")
    prefs = ts.view.preferences
    assert (prefs.latest_end.time, prefs.latest_end.hard) == ("14:00", True) and not prefs.day_windows
    assert ts.question is None or ts.question.purpose != "clarify"


def test_a_time_for_every_day_needs_a_verb_of_wanting_and_talk_of_classes(ts):
    for text in ("до 14:00", "заканчивались до 14:00", "хочу до 14:00"):
        fallback_v2.run(ts, text)
        assert nothing_stored(ts), text


def test_an_earlier_for_every_day_still_asks_which_day(ts):
    fallback_v2.run(ts, "хочу чтобы пары заканчивались пораньше")
    assert ts.question is not None and ts.question.title == templates.t("ru", "q_win_day") and nothing_stored(ts)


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
