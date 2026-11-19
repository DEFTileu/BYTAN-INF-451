"""Offline regressions for deterministic assistant dialogue mutations."""

import pytest
import os

from bytan.assistant import fallback_v2
from bytan.assistant.runtime import TurnState
from bytan.assistant.tools_v2 import execute
from bytan.db import SessionLocal
from bytan.plan_service import PlanService
from tests.assistant_v2 import events, make_chat, make_env, make_ts, run_turn
from tests.conftest import isolate_provider_credentials


def _turn(db, lang="en"):
    ts = make_ts(db, lang=lang)
    return ts


def _preferences(ts, **args):
    return execute(ts, "seed", "set_preferences", args)


def _days(ts):
    return {item.day: item.hard for item in ts.view.preferences.free_days}


def test_optional_course_removal_keeps_other_courses_and_mandatory_confirmation():
    with SessionLocal() as db:
        ts = _turn(db)
        execute(ts, "add1", "edit_plan", {"add": ["INF271"]})
        assert "INF271" in {course.code for course in ts.view.courses}
        fallback_v2.run(ts, "remove INF271")
        assert "INF271" not in {course.code for course in ts.view.courses}
        assert "INF351" in {course.code for course in ts.view.courses}

        fallback_v2.run(ts, "remove INF351")
        assert ts.question is not None and ts.question.purpose == "confirm"
        assert "INF351" in {course.code for course in ts.view.courses}


@pytest.mark.parametrize("text", ["не удаляй INF271", "do not remove INF271"])
def test_negated_removal_does_not_mutate_plan(text):
    with SessionLocal() as db:
        ts = _turn(db)
        execute(ts, "add", "edit_plan", {"add": ["INF271"]})
        before = ts.view.version
        previous_calls = len(ts.calls)
        fallback_v2.run(ts, text)
        assert "INF271" in {course.code for course in ts.view.courses}
        assert ts.view.version == before
        assert not any(call.name == "edit_plan" for call in ts.calls[previous_calls:])


@pytest.mark.parametrize("text", ["не строй расписание", "do not build a timetable"])
def test_negated_build_does_not_build_or_edit(text):
    with SessionLocal() as db:
        ts = _turn(db)
        before = ts.view.version
        fallback_v2.run(ts, text)
        assert ts.view.version == before
        assert ts.ui is None
        assert not any(call.name in {"get_alternatives", "edit_plan", "set_preferences"} for call in ts.calls)


@pytest.mark.parametrize("text", ["сделай свободным вторник вместо пятницы", "Tuesday instead of Friday"])
def test_free_day_replacement_changes_named_day_and_keeps_other_preferences(text):
    with SessionLocal() as db:
        ts = _turn(db, "ru" if text.startswith("сделай") else "en")
        _preferences(ts, free_days=[{"day": "fri", "hard": True}],
                    earliest_start={"time": "10:00", "hard": False})
        fallback_v2.run(ts, text)
        assert _days(ts) == {"tue": True}
        assert ts.view.preferences.earliest_start.time == "10:00"


def test_adding_a_free_day_preserves_the_existing_one():
    with SessionLocal() as db:
        ts = _turn(db)
        _preferences(ts, free_days=[{"day": "fri", "hard": True}],
                     earliest_start={"time": "10:00", "hard": False})
        fallback_v2.run(ts, "and Monday free too")
        assert _days(ts) == {"fri": True, "mon": True}
        assert ts.view.preferences.earliest_start.time == "10:00"


def test_cancelling_a_free_day_removes_only_that_day():
    with SessionLocal() as db:
        ts = _turn(db, "ru")
        _preferences(ts, free_days=[{"day": "fri", "hard": True}, {"day": "mon", "hard": False}],
                     earliest_start={"time": "10:00", "hard": False})
        fallback_v2.run(ts, "не хочу свободную пятницу")
        assert _days(ts) == {"mon": False}
        assert ts.view.preferences.earliest_start.time == "10:00"


def test_cancelling_the_last_free_day_uses_the_explicit_clear_operation():
    with SessionLocal() as db:
        ts = _turn(db, "ru")
        _preferences(ts, free_days=[{"day": "fri", "hard": True}])
        fallback_v2.run(ts, "не хочу свободную пятницу")
        assert not _days(ts)
        assert ts.calls[-1].name == "set_preferences" and ts.calls[-1].status == "ok"


def test_free_day_replacement_preserves_softness_unless_the_request_changes_it():
    with SessionLocal() as db:
        ts = _turn(db, "en")
        _preferences(ts, free_days=[{"day": "fri", "hard": False}])
        fallback_v2.run(ts, "Tuesday instead of Friday")
        assert _days(ts) == {"tue": False}


def test_preference_cancellation_does_not_undo_or_remove_a_course_code():
    with SessionLocal() as db:
        ts = _turn(db, "ru")
        _preferences(ts, latest_end={"time": "18:00", "hard": True})
        execute(ts, "add", "edit_plan", {"add": ["INF271"]})
        before = ts.view.version
        fallback_v2.run(ts, "отмени ограничение до 18:00 INF271")
        assert ts.view.preferences.latest_end is None
        assert "INF271" in {course.code for course in ts.view.courses}
        assert ts.view.version == before + 1
        assert not any(call.name == "undo_last_change" for call in ts.calls)


def test_negated_free_day_request_with_course_code_only_cancels_the_preference():
    with SessionLocal() as db:
        ts = _turn(db, "ru")
        _preferences(ts, free_days=[{"day": "fri", "hard": True}])
        execute(ts, "add", "edit_plan", {"add": ["INF271"]})
        fallback_v2.run(ts, "не хочу свободную пятницу INF271")
        assert not _days(ts)
        assert "INF271" in {course.code for course in ts.view.courses}


def test_kazakh_no_classes_on_friday_creates_hard_free_day():
    with SessionLocal() as db:
        ts = _turn(db, "kk")
        fallback_v2.run(ts, "жұма күні сабақ болмасын")
        assert _days(ts) == {"fri": True}


def test_clear_latest_end_and_earliest_start_clear_only_the_requested_fields():
    with SessionLocal() as db:
        ts = _turn(db, "ru")
        _preferences(ts, earliest_start={"time": "09:00", "hard": True},
                     latest_end={"time": "18:00", "hard": True},
                     free_days=[{"day": "fri", "hard": True}])
        fallback_v2.run(ts, "убери ограничение до 18:00")
        assert ts.view.preferences.latest_end is None
        assert ts.view.preferences.earliest_start.time == "09:00"
        assert _days(ts) == {"fri": True}

        fallback_v2.run(ts, "clear earliest start")
        assert ts.view.preferences.earliest_start is None
        assert _days(ts) == {"fri": True}


def test_clear_all_wishes_clears_supported_preferences():
    with SessionLocal() as db:
        ts = _turn(db)
        _preferences(ts, earliest_start={"time": "09:00", "hard": True},
                     latest_end={"time": "18:00", "hard": True},
                     free_days=[{"day": "fri", "hard": True}], interests=["ai_ml"])
        fallback_v2.run(ts, "clear all wishes")
        assert not _days(ts)
        assert ts.view.preferences.earliest_start is None
        assert ts.view.preferences.latest_end is None
        assert not ts.view.interests
        assert ts.view.preferences.minimize_gaps is False


def test_ambiguous_negative_time_request_clarifies_without_mutating_or_undoing():
    with SessionLocal() as db:
        ts = _turn(db)
        _preferences(ts, earliest_start={"time": "09:00", "hard": True})
        before = ts.view.version
        previous_calls = len(ts.calls)
        fallback_v2.run(ts, "не хочу после 10")
        assert ts.view.preferences.earliest_start.time == "09:00"
        assert ts.view.version == before
        assert not any(call.name in {"set_preferences", "undo_last_change"} for call in ts.calls[previous_calls:])
        assert ts.sentences


@pytest.mark.parametrize("lang,text", [
    ("ru", "посоветуй курсы"),
    ("en", "recommend courses"),
    ("kk", "курс ұсын"),
])
def test_plain_recommendation_requests_use_existing_grounded_elective_path(lang, text):
    with SessionLocal() as db:
        ts = _turn(db, lang)
        fallback_v2.run(ts, text)
        assert ts.question is not None and ts.question.purpose == "choose_elective"
        # The server-built question is grounded in the term's elective candidates.
        assert ts.question.options and all(option.id for option in ts.question.options)
        assert any(call.name == "get_elective_options" for call in ts.calls)


def test_recommendation_routing_works_through_the_production_turn_runner():
    with SessionLocal() as db:
        env = make_env(db, language="en")
        frames = run_turn(env, make_chat(db, env), text="recommend courses")
        assert any(tool["name"] == "get_elective_options" and tool["status"] == "ok"
                   for tool in events(frames, "tool"))
        assert events(frames, "question")[-1]["purpose"] == "choose_elective"


def test_ordinary_test_settings_ignore_ambient_provider_credentials(monkeypatch):
    monkeypatch.setenv("BYTAN_LIVE_EVALS", "0")
    monkeypatch.setenv("BYTAN_LLM_API_KEY", "ambient-test-key")
    monkeypatch.setenv("OPENROUTER_API_KEY", "ambient-legacy-test-key")
    isolate_provider_credentials()
    assert os.environ["BYTAN_LLM_API_KEY"] == ""
    assert os.environ["OPENROUTER_API_KEY"] == ""


def test_live_eval_opt_in_preserves_explicit_provider_key_without_calling_provider(monkeypatch):
    monkeypatch.setenv("BYTAN_LIVE_EVALS", "1")
    monkeypatch.setenv("BYTAN_LLM_API_KEY", "test-live-key")
    isolate_provider_credentials()
    assert os.environ["BYTAN_LLM_API_KEY"] == "test-live-key"


def test_live_eval_opt_in_preserves_legacy_provider_key_without_calling_provider(monkeypatch):
    monkeypatch.setenv("BYTAN_LIVE_EVALS", "1")
    monkeypatch.setenv("BYTAN_LLM_API_KEY", "")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-legacy-live-key")
    isolate_provider_credentials()
    assert os.environ["OPENROUTER_API_KEY"] == "test-legacy-live-key"


def _production_setup(db, lang="en", *, free_days=None, earliest=None, latest=None, interests=None, course=False):
    env = make_env(db, language=lang)
    chat = make_chat(db, env)
    ts = TurnState(env, "s5", lang)
    ts.current_view()
    prefs = {}
    if free_days is not None:
        prefs["free_days"] = free_days
    if earliest is not None:
        prefs["earliest_start"] = earliest
    if latest is not None:
        prefs["latest_end"] = latest
    if interests is not None:
        prefs["interests"] = interests
    if prefs:
        execute(ts, "seed-prefs", "set_preferences", prefs)
    if course:
        execute(ts, "seed-course", "edit_plan", {"add": ["INF271"]})
    return env, chat


def _production_turn(db, text, lang="en", **setup):
    env, chat = _production_setup(db, lang, **setup)
    frames = run_turn(env, chat, text=text)
    view = PlanService(db, env.account, env.loader).view("s5")
    tools = [item for item in events(frames, "tool") if item["status"] != "running"]
    return view, tools, events(frames, "question"), events(frames, "done")


def _mutation_tools(tools):
    return [item["name"] for item in tools if item["name"] in {"edit_plan", "set_preferences", "undo_last_change"}]


@pytest.mark.parametrize("text", [
    "I don't want to remove INF271",
    "don't clear earliest start",
    "don't clear all wishes",
    "don't build a timetable",
])
def test_production_turn_negated_mutations_leave_persisted_plan_unchanged(text):
    with SessionLocal() as db:
        env, chat = _production_setup(
            db, "en", free_days=[{"day": "fri", "hard": False}], earliest={"time": "10:00", "hard": True},
            latest={"time": "18:00", "hard": True}, interests=["ai_ml"], course=True)
        initial = PlanService(db, env.account, env.loader).view("s5")
        frames = run_turn(env, chat, text=text)
        after = PlanService(db, env.account, env.loader).view("s5")
        tools = [item for item in events(frames, "tool") if item["status"] != "running"]
        assert after.version == initial.version
        assert after.model_dump(mode="json") == initial.model_dump(mode="json")
        assert not _mutation_tools(tools)
        assert events(frames, "done")


@pytest.mark.parametrize("text", ["отмени ограничение начала", "отмени ограничение не раньше 10"])
def test_production_turn_clears_only_explicitly_named_start_restriction(text):
    with SessionLocal() as db:
        view, tools, _, done = _production_turn(
            db, text, "ru", earliest={"time": "10:00", "hard": True}, latest={"time": "18:00", "hard": True})
        assert view.preferences.earliest_start is None
        assert view.preferences.latest_end.time == "18:00"
        assert "set_preferences" in _mutation_tools(tools)
        assert "undo_last_change" not in _mutation_tools(tools)
        assert done


def test_production_turn_clarifies_an_unidentified_restriction_without_undoing():
    with SessionLocal() as db:
        initial, tools, questions, done = _production_turn(
            db, "отмени ограничение", "ru", earliest={"time": "10:00", "hard": True},
            latest={"time": "18:00", "hard": True})
        assert initial.preferences.earliest_start.time == "10:00"
        assert initial.preferences.latest_end.time == "18:00"
        assert not _mutation_tools(tools)
        assert questions or done


@pytest.mark.parametrize("text,course_present", [
    ("add INF271 and keep Friday free", False),
    ("remove INF271 and keep Friday free", True),
])
def test_production_turn_clarifies_mixed_course_and_preference_mutations_atomically(text, course_present):
    with SessionLocal() as db:
        env, chat = _production_setup(db, "en", course=course_present)
        initial = PlanService(db, env.account, env.loader).view("s5")
        frames = run_turn(env, chat, text=text)
        after = PlanService(db, env.account, env.loader).view("s5")
        tools = [item for item in events(frames, "tool") if item["status"] != "running"]
        assert after.version == initial.version
        assert after.model_dump(mode="json") == initial.model_dump(mode="json")
        assert not _mutation_tools(tools)
        assert events(frames, "done")


@pytest.mark.parametrize("text", ["move classes to Tuesday instead of Friday", "Tuesday and Wednesday instead of Friday"])
def test_production_turn_clarifies_unsupported_day_replacement_without_mutating(text):
    with SessionLocal() as db:
        initial, tools, questions, done = _production_turn(
            db, text, "en", free_days=[{"day": "fri", "hard": False}], earliest={"time": "10:00", "hard": False})
        assert {day.day: day.hard for day in initial.preferences.free_days} == {"fri": False}
        assert initial.preferences.earliest_start.time == "10:00"
        assert not _mutation_tools(tools)
        assert questions or done


@pytest.mark.parametrize("text,lang", [
    ("Tuesday and Wednesday free instead of Friday", "en"),
    ("сделай свободными вторник и среду вместо пятницы", "ru"),
    ("move classes to Tuesday instead of keeping Friday free", "en"),
])
def test_production_turn_rejects_invalid_day_replacement_atomically(text, lang):
    with SessionLocal() as db:
        env, chat = _production_setup(
            db, lang, free_days=[{"day": "fri", "hard": False}, {"day": "mon", "hard": True}],
            earliest={"time": "10:00", "hard": False}, latest={"time": "18:00", "hard": True}, course=True)
        initial = PlanService(db, env.account, env.loader).view("s5")
        frames = run_turn(env, chat, text=text)
        after = PlanService(db, env.account, env.loader).view("s5")
        tools = [item for item in events(frames, "tool") if item["status"] != "running"]
        assert after.version == initial.version
        assert after.model_dump(mode="json") == initial.model_dump(mode="json")
        assert not _mutation_tools(tools)
        assert events(frames, "done")


@pytest.mark.parametrize("text,lang", [
    ("add Monday as a free day", "en"),
    ("добавь свободный понедельник", "ru"),
])
def test_production_turn_explicit_free_day_add_preserves_saved_preferences(text, lang):
    with SessionLocal() as db:
        view, tools, _, done = _production_turn(
            db, text, lang, free_days=[{"day": "fri", "hard": False}],
            earliest={"time": "10:00", "hard": False}, latest={"time": "18:00", "hard": True})
        assert {day.day: day.hard for day in view.preferences.free_days} == {"fri": False, "mon": True}
        assert view.preferences.earliest_start.time == "10:00"
        assert view.preferences.latest_end.time == "18:00"
        assert "set_preferences" in _mutation_tools(tools)
        assert done


@pytest.mark.parametrize("text,expected", [
    ("Tuesday instead of Friday", False),
    ("Tuesday must be free instead of Friday", True),
    ("prefer Tuesday free instead of Friday", False),
])
def test_production_turn_day_replacement_respects_explicit_or_inherited_strength(text, expected):
    with SessionLocal() as db:
        view, tools, _, done = _production_turn(
            db, text, "en", free_days=[{"day": "fri", "hard": False}],
            earliest={"time": "10:00", "hard": False})
        assert {day.day: day.hard for day in view.preferences.free_days} == {"tue": expected}
        assert view.preferences.earliest_start.time == "10:00"
        assert "set_preferences" in _mutation_tools(tools)
        assert done
