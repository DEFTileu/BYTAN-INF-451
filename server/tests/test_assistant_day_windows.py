"""One-day time wishes in the assistant: the tool merges day windows, the reply states the scope that was stored, the
offline router reads them or asks, and the owner's real chat ends on MDE162-08P. No model is called anywhere here."""

import re

import pytest

from bytan import demo_v2
from bytan.assistant import context, fallback_v2, templates, turn_v2
from bytan.assistant.facts import check
from bytan.assistant.tools_v2 import TOOLS, SetPreferencesIn, openai_tools, run_tool
from bytan.config import Settings
from bytan.db import MessageRow, SessionLocal
from bytan.domain.plan import slot_keys
from bytan.plan_service import PlanService
from bytan.schemas import ChooseElectiveOp, Meeting, SetRegisteredOp
from tests.assistant_v2 import events, make_chat, make_env, make_ts, run_turn
from tests.test_owner_demo import OWNER, PICK


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    monkeypatch.setattr(turn_v2, "settings", lambda: Settings(openrouter_key=""))


@pytest.fixture
def ts():
    with SessionLocal() as db:
        yield make_ts(db)


def windows(ts):
    return {w.day: (w.earliest_start, w.latest_end, w.hard, w.bias) for w in ts.view.preferences.day_windows}


# ---------- the tool ----------

def test_a_window_reaches_the_plan_and_no_plan_wide_time_is_set(ts):
    out = run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14", "hard": False}]})
    assert out.status == "ok"
    assert windows(ts) == {"mon": (None, "14:00", False, None)}  # '14' is read as 14:00, like the op reads it
    assert ts.view.preferences.latest_end is None and ts.view.preferences.earliest_start is None


def test_a_window_given_again_keeps_the_other_days_and_the_fields_it_was_not_given(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00", "hard": True}]})
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "fri", "earliest_start": "10.30", "hard": False}]})
    assert windows(ts) == {"mon": (None, "14:00", True, None), "fri": ("10:30", None, False, None)}
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}]})
    assert windows(ts) == {"mon": (None, "14:00", True, "early"), "fri": ("10:30", None, False, None)}


def test_clearing_day_windows_makes_the_given_list_the_whole_list(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}, {"day": "fri", "bias": "late"}]})
    run_tool(ts, "set_preferences", {"clear": ["day_windows"], "day_windows": [{"day": "tue", "bias": "late"}]})
    assert windows(ts) == {"tue": (None, None, False, "late")}
    run_tool(ts, "set_preferences", {"clear": ["day_windows"]})
    assert windows(ts) == {}


@pytest.mark.parametrize("raw", [{"day": "mon"}, {"day": "mon", "latest_end": "25"}, {"day": "mon", "earliest_start": "15:00", "latest_end": "10:00"}])
def test_a_window_with_nothing_in_it_or_an_impossible_time_is_a_validation_error(ts, raw):
    before = ts.view.version
    out = run_tool(ts, "set_preferences", {"day_windows": [raw]})
    assert out.status == "validation_error" and ts.current_view().version == before


def test_the_result_says_what_was_stored_per_day_and_which_sections_moved(ts):
    out = run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00", "hard": False, "bias": "early"}]})
    assert out.data["effective"] == "mon only: end <= 14:00 (soft), as early as possible"
    assert set(out.data["moved"]) == {"added", "removed"}


def test_only_a_change_of_a_wish_the_timetable_is_built_from_reports_moved_sections(ts):
    assert "moved" not in run_tool(ts, "set_preferences", {"interests": ["ai_ml"]}).data
    again = run_tool(ts, "set_preferences", {"free_days": [{"day": "sat", "hard": False}]})
    assert "moved" in again.data
    repeated = run_tool(ts, "set_preferences", {"free_days": [{"day": "sat", "hard": False}]})
    assert "effective" not in repeated.data and "moved" not in repeated.data  # nothing changed, so nothing is claimed


def test_the_tool_description_teaches_day_windows_with_three_examples():
    text = TOOLS["set_preferences"].description
    for example in ("bias:'early'", "latest_end:'14:00'", "earliest_start:'10:00'", "hard:true"):
        assert example in text
    assert "ONE day" in text and "day_windows" in text
    schema = next(x for x in openai_tools() if x["function"]["name"] == "set_preferences")["function"]["parameters"]
    assert {"day_windows", "earliest_start", "latest_end"} <= set(schema["properties"])
    assert "day_windows" in schema["properties"]["clear"]["items"]["enum"]


def test_the_input_model_reads_the_same_times_as_the_op():
    args = SetPreferencesIn.model_validate({"day_windows": [{"day": "tue", "earliest_start": "10", "hard": True}]})
    assert args.day_windows[0].earliest_start == "10" and args.day_windows[0].hard is True


# ---------- what the model is shown ----------

def test_the_state_block_shows_the_windows_so_the_model_neither_asks_nor_overwrites_them(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00", "hard": False, "bias": "early"}]})
    state = context.render_state(ts, ts.view, [])
    assert "mon only: end <= 14:00 (soft), as early as possible" in state


def test_vr_rooms_and_an_occupied_hard_free_day_are_visible_to_the_model(monkeypatch):
    monkeypatch.setattr(demo_v2, "DATA", OWNER)
    with SessionLocal() as db:
        turn = make_ts(db)
        turn.set_view(turn.service.apply(
            "s5", [SetRegisteredOp(code="MDE153", section_ids=["MDE153-01N"])], "student", turn.version,
        ).view)
        result = run_tool(turn, "set_preferences", {"free_days": [{"day": "fri", "hard": True}]})
        assert result.data["timetable"]["occupied_hard_free_days"] == [
            {"day": "fri", "section": "MDE153-01N", "registered": True},
        ]
        state = context.render_state(turn, turn.view, [])
        assert "fri MDE153-01N 14:30–15:20 room VR 88 (registered)" in state
        assert "hard free days still occupied: fri MDE153-01N (registered)" in state
        for sentence in ("Пятница свободна (жёстко).", "В пятницу нет пар.", "No classes on Friday.",
                         "Friday has no classes.", "В пятницу больше нет пар.",
                         "Friday is free and you can add another course if you want."):
            assert not check(sentence, turn.facts).ok, sentence
        assert check("Если пятница свободна, можно добавить курс.", turn.facts).ok
        assert check("Записал пожелание освободить пятницу, но MDE153-01N остаётся.", turn.facts).ok
        for sentence in ("MDE153-01N satisfies all your saved preferences.",
                         "**MDE153-01N** meets all saved preferences.",
                         "MDE153-01N has no clashes and meets all saved preferences."):
            assert not check(sentence, turn.facts).ok, sentence
        assert check("MDE153-01N remains on Friday, so your timetable no longer meets all saved preferences.",
                     turn.facts).ok


def test_room_labels_are_shown_without_guessing_the_delivery_format(ts):
    tt = ts.view.timetable
    assert tt is not None
    meetings = [
        Meeting(section_id="INF351-02P", course_code="INF351", kind="practice", weekday="mon",
                start="10:30", end="11:20", room="VR 22"),
        Meeting(section_id="INF351-01N", course_code="INF351", kind="lecture", weekday="mon",
                start="11:30", end="12:20", room="F305"),
    ]
    view = ts.view.model_copy(update={"timetable": tt.model_copy(update={"meetings": meetings})})
    state = context.render_state(ts, view, [])
    assert "mon INF351-02P 10:30–11:20 room VR 22" in state
    assert "F305" not in state


def test_a_sentence_about_a_stored_window_passes_the_fact_check_and_another_time_does_not(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00", "hard": False}]})
    assert check("Понедельник: конец не позже 14:00.", ts.facts).ok
    assert not check("Понедельник: конец не позже 15:00.", ts.facts).ok


def test_window_claims_use_the_saved_weekday_bound_and_hardness(ts):
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00", "hard": False}]})
    ts.facts.time("14:00", "unrelated_tool_time")
    for sentence in (
        "Monday: preferably finish by 14:00.",
        "В понедельник желательно закончить не позже 14:00.",
        "Дүйсенбіде сабақтар 14:00-ге дейін аяқталса жақсы.",
    ):
        assert check(sentence, ts.facts).ok, sentence
    for sentence in (
        "Friday: finish by 14:00.",
        "End by 14:00 every day.",
        "Monday: start no earlier than 14:00.",
        "Monday: a firm finish by 14:00.",
        "The hard cutoff is at 14:00 on Friday.",
        "Monday and Friday: finish by 14:00.",
        "Friday and Monday: finish by 14:00.",
        "Friday, Tuesday, Monday: finish by 14:00.",
        "Monday: finish by 14:00, and Friday: finish by 14:00.",
        "В пятницу до 14:00.",
        "Жұмада сабақтар 14:00-ге дейін аяқталады.",
    ):
        assert not check(sentence, ts.facts).ok, sentence
    run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "15:00", "hard": True}]})
    assert not check("Monday: finish by 14:00.", ts.facts).ok
    assert not check("Monday: preferably finish by 15:00.", ts.facts).ok


def test_grounding_keeps_distinct_bounds_scoped_in_the_same_sentence(ts):
    run_tool(ts, "set_preferences", {"day_windows": [
        {"day": "mon", "latest_end": "14:00", "hard": False},
        {"day": "fri", "earliest_start": "10:00", "hard": True},
    ]})
    assert check("Monday: preferably finish by 14:00 and Friday: start not before 10:00.", ts.facts).ok
    assert not check("Monday: preferably finish by 14:00 and start not before 10:00.", ts.facts).ok


def test_model_clarification_does_not_replay_one_fragment_offline():
    from tests.assistant_v2 import scripted

    with SessionLocal() as db:
        env = make_env(db, provider=scripted({"calls": [{"name": "ask_question", "arguments": {
            "purpose": "clarify", "title": "Which day?", "options": [
                {"label": "Monday: by 14:00"}, {"label": "Friday: by 14:00"}],
        }}]}, {"text": "Choose one day."}))
        chat = make_chat(db, env)
        asked = run_turn(env, chat, text="Preferably Monday Friday by 14:00")
        q = events(asked, "question")[0]
        env.provider = None
        answer = run_turn(env, chat, action=(q["id"], [q["options"][0]["id"]]))
        assert not events(answer, "plan") and not events(answer, "error")
        assert events(answer, "done")[0]["text"] == templates.t("en", "q_win_restate")
        assert not PlanService(db, env.account, env.loader).view("s5").preferences.day_windows


def test_the_clarify_question_may_offer_times_but_not_state_a_time_the_data_lacks(ts):
    options = [{"label": "до 12:00"}, {"label": "до 14:00"}, {"label": "как можно раньше"}]
    ok = run_tool(ts, "ask_question", {"purpose": "clarify", "title": "До какого времени в понедельник нужно закончить?", "options": options})
    assert ok.status == "ok" and ts.question is not None
    bad = run_tool(ts, "ask_question", {"purpose": "clarify", "title": "Практика в 07:45, подходит?",
                                        "options": [{"label": "да"}, {"label": "нет"}]})
    assert bad.status == "validation_error"


@pytest.mark.parametrize("title, label", [
    ("Сейчас в понедельник пары до 19:30. До какого времени закончить?", "до 12:00"),  # a time claim in the title
    ("До какого времени в понедельник закончить?", "INF351-03N после 20:00"),  # a section's time claim in a label
    ("Жұмада қай уақытта аяқталсын?", "INF351-03N 14:00-ге дейін"),
    ("Жұмада сабақ 07:45-ке дейін аяқталады ма?", "14:00-ге дейін"),
    ("Жұмада қай уақытта аяқталсын?", "Практика 07:45-ке дейін аяқталады"),
])
def test_the_exemption_is_for_option_labels_without_a_code_only(ts, title, label):
    out = run_tool(ts, "ask_question", {"purpose": "clarify", "title": title,
                                        "options": [{"label": label}, {"label": "как можно раньше"}]})
    assert out.status == "validation_error" and ts.question is None


def test_the_history_shows_the_model_the_clarify_question_it_asked():
    row = MessageRow(role="assistant", text="", payload={"v2": {"question": {
        "purpose": "clarify", "title": "До какого времени в понедельник нужно закончить?",
        "options": [{"id": "o1", "label": "до 12:00"}, {"id": "o2", "label": "как можно раньше"}]}}})
    other = MessageRow(role="assistant", text="", payload={"v2": {"question": {
        "purpose": "choose_term", "title": "Какой семестр показать?", "options": [{"id": "s6", "label": "x"}]}}})
    user = MessageRow(role="user", text="привет", payload={})
    shown = context.history([user, row, user, other])
    assert shown[1]["content"] == "[asked: До какого времени в понедельник нужно закончить? options: до 12:00 | как можно раньше]"
    assert shown[3]["content"] == ""  # a question the server built is not repeated to the model


# ---------- the reply never claims a wider scope than was stored ----------

@pytest.mark.parametrize("lang, day", [("ru", "понедельник"), ("en", "monday"), ("kk", "дүйсенбі")])
def test_the_sentence_for_a_window_names_its_day_and_never_reads_as_a_plan_wide_time(lang, day):
    with SessionLocal() as db:
        ts = make_ts(db, lang=lang)
        run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "latest_end": "14:00", "hard": False, "bias": "early"}]})
        said = " ".join(ts.sentences).casefold()
        plan_wide = templates.t(lang, "p_latest", time="14:00", mode=templates.t(lang, "p_soft")).casefold()
        assert re.search(rf"{day}: [^.]*14:00", said), said
        # the plan-wide phrase may only appear inside the day's own phrase, never on its own
        assert plan_wide in said and said.count(plan_wide) == 1 and said.index(f"{day}: ") < said.index(plan_wide)
        assert ts.view.preferences.latest_end is None


@pytest.mark.parametrize("lang", ["ru", "en", "kk"])
def test_a_change_that_moved_nothing_says_so_plainly_and_offers_to_pin(lang):
    said = templates.timetable_moved(lang, [], [])
    assert said == templates.t(lang, "tt_same")
    assert templates.timetable_moved(lang, ["MDE162-08P"], ["MDE162-04P"]).count("MDE162") == 2


def test_the_offline_reply_after_a_window_says_whether_the_timetable_moved():
    with SessionLocal() as db:
        ts = make_ts(db, lang="ru")
        run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}]})
        run_tool(ts, "set_preferences", {"day_windows": [{"day": "mon", "bias": "early"}]})  # unchanged: no second claim
        said = " ".join(ts.sentences)
        assert "Расписание" in said and said.count("Расписание") == 1


# ---------- the prompt ----------

def test_the_prompt_teaches_day_windows_the_one_question_and_the_scope_of_the_reply():
    prompt = turn_v2.SYSTEM_PROMPT
    assert "A time wish about ONE day is a day window" in prompt and "never a plan-wide" in prompt
    assert "Ask before guessing, once, short" in prompt and 'ask_question(purpose="clarify")' in prompt
    assert "До какого времени в понедельник нужно закончить?" in prompt
    assert '"до 12:00", "до 14:00", "как можно раньше"' in prompt
    assert "Never ask the same thing twice" in prompt and "One question per turn" in prompt
    assert "never wider" in prompt and "if it did not, say so plainly and offer to pin a section" in prompt
    assert prompt.count("Ask only when the answer changes what you do") == 0 and "answer changes what you do" in prompt


# ---------- the offline router ----------

@pytest.mark.parametrize("text, day, window", [
    ("в понедельник пораньше", "mon", (None, None, False, "early")),
    ("early on Monday", "mon", (None, None, False, "early")),
    ("пятница не позже 14:00", "fri", (None, "14:00", True, None)),
    ("в пятницу не позже 14:00", "fri", (None, "14:00", True, None)),
    ("Friday not later than 14:00", "fri", (None, "14:00", True, None)),
    ("желательно во вторник не позже 15", "tue", (None, "15:00", False, None)),
    ("вторник не раньше 10", "tue", ("10:00", None, True, None)),
    ("Tuesday not earlier than 10.30", "tue", ("10:30", None, True, None)),
    ("в среду попозже", "wed", (None, None, False, "late")),
    ("пн не позже 12:00 и пораньше", "mon", (None, "12:00", True, "early")),
    ("жұма мүмкін болғанша ерте", "fri", (None, None, False, "early")),
])
def test_the_router_turns_a_one_day_time_wish_into_a_day_window_not_a_plan_wide_time(ts, text, day, window):
    fallback_v2.run(ts, text)
    got = windows(ts)
    assert got == {day: window}
    assert ts.view.preferences.earliest_start is None and ts.view.preferences.latest_end is None


def test_a_wish_for_two_days_gives_each_its_own_window(ts):
    fallback_v2.run(ts, "в понедельник и среду не позже 16:00")
    assert windows(ts) == {"mon": (None, "16:00", True, None), "wed": (None, "16:00", True, None)}


def test_a_second_wish_for_the_same_day_adds_to_the_window_it_has(ts):
    fallback_v2.run(ts, "в понедельник не позже 14:00")
    fallback_v2.run(ts, "в понедельник пораньше")
    assert windows(ts) == {"mon": (None, "14:00", True, "early")}


@pytest.mark.parametrize("text", ["и Понедельник можно по раньше чтобы дальше на работу", "Monday earlier so I can go to work"])
def test_an_earlier_with_a_reason_is_asked_not_guessed(ts, text):
    version = ts.view.version
    fallback_v2.run(ts, text)
    q = ts.question
    assert q is not None and q.purpose == "clarify" and len(q.options) == 3
    assert [o.label.split(": ")[1] for o in q.options][:2] in (["до 12:00", "до 14:00"], ["by 12:00", "by 14:00"])
    assert ts.current_view().version == version and not windows(ts)  # nothing was stored before the answer


def test_without_a_day_the_router_asks_which_day_from_the_days_of_the_timetable():
    with SessionLocal() as db:
        ts = make_ts(db, lang="ru")
        fallback_v2.run(ts, "хочу чтобы пары заканчивались пораньше")
        q = ts.question
        assert q is not None and q.purpose == "clarify" and q.title == templates.t("ru", "q_win_day")
        assert 2 <= len(q.options) <= 4 and not windows(ts)


@pytest.mark.parametrize("text", ["не раньше 10", "пятница свободна", "расскажи про INF271"])
def test_a_message_that_is_not_a_one_day_time_wish_is_left_to_the_old_paths(ts, text):
    fallback_v2.run(ts, text)
    assert not windows(ts)
    if text == "не раньше 10":
        assert ts.view.preferences.earliest_start.time == "10:00"


def test_a_free_day_with_a_start_time_keeps_its_old_meaning(ts):
    fallback_v2.run(ts, "пятница свободна, не раньше 10")
    assert not windows(ts)
    assert [f.day for f in ts.view.preferences.free_days] == ["fri"] and ts.view.preferences.earliest_start.time == "10:00"


@pytest.mark.parametrize("lang, days", [("ru", templates.DAYS_FULL["ru"]), ("en", templates.DAYS_FULL["en"]), ("kk", templates.DAYS_FULL["kk"])])
def test_every_option_the_router_offers_is_read_back_by_the_router(lang, days):
    for day in days:
        for key, time in (("o_win_until", "14:00"), ("o_win_from", "10:00"), ("o_win_early", None), ("o_win_late", None)):
            label = templates.t(lang, key, day=templates.day_name(lang, day).capitalize(), time=time)
            with SessionLocal() as db:
                ts = make_ts(db, lang=lang)
                fallback_v2.run(ts, f"The student chose: {label}")
                got = windows(ts)
                assert list(got) == [day], (label, got)
                assert (got[day][1] == "14:00") == (key == "o_win_until"), label
                assert (got[day][0] == "10:00") == (key == "o_win_from"), label
                assert got[day][3] == {"o_win_early": "early", "o_win_late": "late"}.get(key), label


# ---------- the clarify flow end to end, offline ----------

def ask_and_answer(db, env, chat, text, option):
    first = run_turn(env, chat, text=text)
    question = events(first, "question")
    assert len(question) == 1 and question[0]["purpose"] == "clarify"
    answer = run_turn(env, chat, action=("clarify", [question[0]["options"][option]["id"]]))
    return first, question[0], answer


def test_an_ambiguous_message_gets_one_question_and_the_answer_sets_the_window_without_a_second_one():
    with SessionLocal() as db:
        env = make_env(db)
        chat = make_chat(db, env)
        first, question, answer = ask_and_answer(db, env, chat, "Monday earlier so I can go to work", 2)
        assert not events(first, "plan") and not events(answer, "error")
        assert not events(answer, "question")  # the answer is applied, not asked about again
        service = PlanService(db, env.account, env.loader)
        assert [(w.day, w.latest_end, w.bias) for w in service.view("s5").preferences.day_windows] == [("mon", None, "early")]
        reply = events(answer, "done")[0]["text"]
        assert "Monday" in reply and "every day" not in reply and "all days" not in reply


def test_answering_with_a_deadline_stores_that_deadline_for_that_day_only():
    with SessionLocal() as db:
        env = make_env(db)
        chat = make_chat(db, env)
        _, _, answer = ask_and_answer(db, env, chat, "Monday earlier so I can go to work", 1)
        prefs = PlanService(db, env.account, env.loader).view("s5").preferences
        assert [(w.day, w.latest_end, w.hard, w.bias) for w in prefs.day_windows] == [("mon", "14:00", True, None)]
        assert prefs.latest_end is None
        assert "clarify" not in [q["purpose"] for q in events(answer, "question")]  # a hard 14:00 may offer the relax card


# ---------- the owner's chat ----------

def test_the_owners_chat_ends_with_mde162_on_its_08_30_practice(monkeypatch):
    monkeypatch.setattr(demo_v2, "DATA", OWNER)
    rows = demo_v2.load_demo().rows
    with SessionLocal() as db:
        env = make_env(db, language="ru")
        service = PlanService(db, env.account, env.loader)
        open5 = [r for r in rows if r.semester == 5 and r.is_slot and r.grade is None]
        service.apply("s5", [ChooseElectiveOp(slot=k, code=PICK[r.slot_group]) for k, r in slot_keys(open5).items()],
                      "student", None, "owner-demo")
        chat = make_chat(db, env)
        run_turn(env, chat, text="можешь и пятницу и понедельник сделать свободным")
        run_turn(env, chat, action=("relax", ["free_day:mon"]))  # "Понедельник — только пожелание"
        before = service.view("s5")
        assert "MDE162-04P" in before.timetable.section_ids and "MDE162-08P" not in before.timetable.section_ids

        asked = run_turn(env, chat, text="и Понедельник можно по раньше чтобы дальше на работу")
        assert [q["purpose"] for q in events(asked, "question")] == ["clarify"] and not events(asked, "plan")
        options = events(asked, "question")[0]["options"]
        assert [o["label"] for o in options] == ["Понедельник: до 12:00", "Понедельник: до 14:00", "Понедельник: как можно раньше"]

        answer = run_turn(env, chat, action=("clarify", [options[2]["id"]]))
        after = service.view("s5")
        assert "MDE162-08P" in after.timetable.section_ids and "MDE162-04P" not in after.timetable.section_ids
        assert [(w.day, w.earliest_start, w.latest_end, w.bias) for w in after.preferences.day_windows] == [("mon", None, None, "early")]
        assert after.preferences.latest_end is None
        assert {f.day: f.hard for f in after.preferences.free_days} == {"fri": True, "mon": False}
        assert not events(answer, "question")
        reply = events(answer, "done")[0]["text"]
        assert "понедельник: лучше как можно раньше" in reply and "MDE162-08P" in reply and "MDE162-04P" in reply
        assert "каждый день" not in reply and "не позже" not in reply
