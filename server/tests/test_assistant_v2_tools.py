"""The 14 tools of assistant v2 (spec §8.3): arguments, envelopes, and what each does to the plan."""

import json
from collections import Counter
from pathlib import Path

import pytest

from bytan import demo_v2
from bytan.assistant import cards, context, questions
from bytan.assistant.runtime import TurnState
from bytan.assistant.tools_v2 import TOOLS, envelope, execute, openai_tools, run_tool
from bytan.db import SessionLocal
from bytan.schemas import ChooseElectiveOp, FreeDayPref, SetPreferencesOp, TimeInput
from tests.assistant_v2 import make_env, make_ts
from tests.evals.harness import DemoLoader

EXPECTED = {"get_academic_record", "find_courses", "get_course", "get_elective_options", "get_sections", "edit_plan",
            "set_preferences", "get_alternatives", "select_alternative", "refresh_seats", "finalize_plan",
            "undo_last_change", "ask_question", "show"}


@pytest.fixture
def ts():
    with SessionLocal() as db:
        yield make_ts(db)


def test_there_are_fourteen_tools_with_flat_schemas():
    assert set(TOOLS) == EXPECTED and len(openai_tools()) == 14
    for entry in openai_tools():
        text = json.dumps(entry)
        assert "$ref" not in text and "$defs" not in text, "the provider needs one flat schema"
        assert entry["function"]["parameters"]["type"] == "object"


def test_every_result_is_a_status_note_data_envelope(ts):
    out = run_tool(ts, "get_academic_record", "{}")
    assert set(envelope(out)) == {"status", "note", "data"} and out.status == "ok"


@pytest.mark.parametrize("name, raw", [
    ("edit_plan", "{not json"),
    ("edit_plan", "{}"),
    ("edit_plan", '{"add": "INF271"}'),
    ("edit_plan", '{"add": ["машинное обучение"]}'),
    ("edit_plan", '{"add": ["INF271"], "surprise": 1}'),
    ("set_preferences", '{"free_days": [{"day": "funday"}]}'),
    ("set_preferences", '{"free_days": [{"day": "fri"}]}'),  # hard or soft must be said, never assumed
    ("set_preferences", "{}"),
    ("ask_question", '{"purpose": "chitchat", "title": "x"}'),
    ("ask_question", '{"purpose": "clarify", "title": "x", "options": [{"label": "only one"}]}'),
    ("get_course", '{"code": 5}'),
    ("find_courses", '{"query": "a"}'),
    ("nonexistent_tool", "{}"),
])
def test_bad_arguments_come_back_as_a_validation_error_with_a_hint(ts, name, raw):
    out = run_tool(ts, name, raw)
    assert out.status == "validation_error" and out.note
    assert ts.view.version == 0


def test_the_hint_never_echoes_the_bad_value(ts):
    out = run_tool(ts, "edit_plan", '{"add": ["SECRET-VALUE-123"]}')
    assert "SECRET-VALUE-123" not in out.note


def test_removing_a_mandatory_course_needs_confirmation_and_changes_nothing(ts):
    out = run_tool(ts, "edit_plan", '{"remove": ["INF351"]}')
    item = out.data["items"][0]
    assert item["status"] == "needs_confirmation" and item["confirm_id"] == "remove:INF351"
    assert ts.service.view("s5").version == 0 and "INF351" in [c.code for c in ts.service.view("s5").courses]
    assert ts.question.purpose == "confirm" and ts.question.ref == "remove:INF351"


def test_the_assistant_cannot_confirm_for_the_student(ts):
    run_tool(ts, "edit_plan", '{"remove": ["INF351"]}')
    again = run_tool(ts, "edit_plan", '{"remove": ["INF351"]}')
    assert again.data["items"][0]["status"] == "needs_confirmation"  # asking twice never applies it
    # and the model cannot pose a confirm for something the server never deferred
    refused = run_tool(ts, "ask_question", json.dumps({"purpose": "confirm", "ref": "remove:INF352", "title": "ok?"}))
    assert refused.status == "validation_error"


def test_a_removed_optional_course_is_removed_without_confirmation(ts):
    run_tool(ts, "edit_plan", '{"electives": [{"slot": "INF3XX", "code": "INF361"}]}')
    out = run_tool(ts, "edit_plan", '{"remove": ["INF361"]}')
    assert out.status == "ok" and out.data["items"][0]["status"] == "applied"


def test_a_refused_course_is_a_validation_error_with_the_rule(ts):
    out = run_tool(ts, "edit_plan", '{"add": ["INF451"]}')
    assert out.status == "validation_error" and "INF351" in out.note
    assert out.data["items"][0]["reason"] == "not_eligible"


def test_a_refused_course_names_its_missing_prerequisites_with_titles_even_for_a_slot():
    with SessionLocal() as db:
        ts = make_ts(db, term="s6")
        out = run_tool(ts, "edit_plan", '{"electives": [{"slot": "INF4XX", "code": "INF456"}]}')
        item = out.data["items"][0]
        assert item["ref"] == "INF4XX" and item["params"] == {"missing": "INF361"}
        assert item["missing"] == [{"code": "INF361", "title": "Machine Learning"}]
        assert ts.facts.courses["INF456"].missing == [("INF361", "Machine Learning")]  # the answer may name them


def test_one_edit_with_several_items_reports_each(ts):
    out = run_tool(ts, "edit_plan", '{"add": ["INF271", "INF451"]}')
    assert out.status == "ok"
    assert [i["status"] for i in out.data["items"]] == ["applied", "rejected"]


def test_the_academic_record_has_no_per_course_grades(ts):
    out = run_tool(ts, "get_academic_record", "{}")
    assert set(out.data) == {"program", "year", "semesters_closed", "credits_earned", "gpa", "failed", "in_progress"}
    assert out.data["failed"] == ["INF271"] and out.data["semesters_closed"] == 4
    assert out.card.kind == "record"


def test_the_record_does_not_count_courses_passed_ahead_as_closed_semesters(monkeypatch):
    # The owner's study plan: semester 5 in progress, three semester-6 courses already passed.
    monkeypatch.setattr(demo_v2, "DATA", Path(demo_v2.__file__).parent / "data" / "demo_owner.json")
    with SessionLocal() as db:
        ts = make_ts(db, term="s6")
        ts.env.account.year = None  # SDU accounts have no profile year, so it comes from the semester
        record = run_tool(ts, "get_academic_record", "{}").data
        assert (record["semesters_closed"], record["year"]) == (4, 3)


def test_a_summer_retake_keeps_the_record_on_the_semesters_already_closed():
    class SummerRetake(DemoLoader):
        """INF271 (semester 3) is being retaken and PSY204 (semester 4) was never taken; nothing else is 'IP'."""

        def __call__(self, refresh):
            data = super().__call__(refresh)
            for r in data.rows:
                if r.code == "INF271":
                    r.grade, r.passed, r.in_progress = "IP", False, True
                elif r.code == "PSY204":
                    r.grade, r.passed = None, False
            return data

    with SessionLocal() as db:
        env = make_env(db)
        env.loader, env.account.year = SummerRetake(), None
        ts = TurnState(env, "s5", "en")
        ts.current_view()
        record = run_tool(ts, "get_academic_record", "{}").data
        assert (record["semesters_closed"], record["year"]) == (4, 3)


def test_the_record_and_the_state_give_the_year_of_a_spring_semester_in_progress():
    class SpringInProgress(DemoLoader):
        """Semesters 1-5 graded and every semester-6 row 'IP': the student is in year 3, planning semester 7."""

        def __call__(self, refresh):
            data = super().__call__(refresh)
            for r in data.rows:
                if r.semester == 5:
                    r.grade, r.passed = "A", True
                elif r.semester == 6:
                    r.grade, r.in_progress = "IP", True
            return data

    with SessionLocal() as db:
        env = make_env(db)
        env.loader, env.account.year = SpringInProgress(), None
        ts = TurnState(env, "s7", "en")
        view = ts.current_view()
        record = run_tool(ts, "get_academic_record", "{}").data
        assert (record["semesters_closed"], record["year"]) == (5, 3)
        assert " · year 3 · " in context.render_state(ts, view, [])  # the state the model reads says the same


def test_a_slot_row_in_progress_counts_as_the_course_it_names():
    class Taken(DemoLoader):
        """The portal shows the technical-elective slot as 'IP' with INF361 selected."""

        def __call__(self, refresh):
            data = super().__call__(refresh)
            slot = next(r for r in data.rows if r.code == "INF3XX")
            slot.grade, slot.passed, slot.in_progress, slot.selected_code, slot.choosable = "IP", False, True, "INF361", False
            return data

    with SessionLocal() as db:
        env = make_env(db)
        env.loader = Taken()
        ts = TurnState(env, "s5", "en")
        ts.current_view()
        assert run_tool(ts, "get_academic_record", "{}").data["in_progress"] == ["INF361"]
        course = run_tool(ts, "get_course", '{"code": "INF361"}').data
        assert (course["status"], course["title"], course["source"]) == ("registered", "Machine Learning", "registered")
        assert "INF3XX" not in [s.code for s in ts.view.slots]


def test_find_courses_reads_a_topic_in_russian_and_gives_the_slot(ts):
    out = run_tool(ts, "find_courses", json.dumps({"query": "машинное обучение"}))
    top = out.data["matches"][0]
    assert top["code"] == "INF361" and top["slot"] == "INF3XX" and top["status"] == "available"


def test_find_courses_by_code_in_the_plan(ts):
    out = run_tool(ts, "find_courses", '{"query": "MAT351", "scope": "plan"}')
    assert [m["code"] for m in out.data["matches"]] == ["MAT351"] and out.data["matches"][0]["in_plan"]


def test_get_course_explains_a_locked_course_with_its_chain(ts):
    out = run_tool(ts, "get_course", '{"code": "INF451"}')
    assert out.data["status"] == "locked" and [m["code"] for m in out.data["missing"]] == ["INF351"]
    assert out.data["missing"][0]["title"] and out.card.data["missing"] == out.data["missing"]
    assert out.data["prerequisite_chain"][0]["code"] == "INF351"
    assert out.card.kind == "locked"


def test_a_course_outside_the_plan_gets_the_cores_verdict_in_the_plans_words():
    with SessionLocal() as db:
        ts = make_ts(db, overlay="add_drop", term="s6")  # INF351 is 'IP' in an earlier semester
        provisional = run_tool(ts, "get_course", '{"code": "INF451"}').data
        assert provisional["status"] == "provisional" and provisional["missing"] == []
        assert provisional["provisional_for"] == [{"code": "INF351", "title": "Software Engineering"}]
        assert run_tool(ts, "get_course", '{"code": "INF351"}').data["status"] == "in_progress"
        found = run_tool(ts, "find_courses", '{"query": "INF45", "scope": "curriculum"}').data["matches"]
        statuses = {m["code"]: m["status"] for m in found}
        assert (statuses["INF451"], statuses["INF455"], statuses["INF453"]) == ("provisional", "locked", "available")


def test_a_passed_course_is_passed_and_one_that_opens_others_names_them(ts):
    assert run_tool(ts, "get_course", '{"code": "INF101"}').data["status"] == "passed"
    opens = run_tool(ts, "get_course", '{"code": "INF372"}').data["opens"]
    assert opens == [{"code": "INF455", "title": "Advanced Web Engineering"}]


def test_get_course_for_an_unknown_code_points_to_find_courses(ts):
    out = run_tool(ts, "get_course", '{"code": "ZZZ999"}')
    assert out.status == "validation_error" and "find_courses" in out.note


def test_get_elective_options_ranks_and_reports_reasons(ts):
    run_tool(ts, "set_preferences", '{"interests": ["ai_ml"]}')
    out = run_tool(ts, "get_elective_options", '{"slot": "INF3XX"}')
    first = out.data["ranked"][0]
    assert first["code"] == "INF361" and {s["name"] for s in first["signals"]} >= {"interest"}
    assert out.card.kind == "electives"


def test_get_elective_options_for_a_wrong_slot_lists_the_real_ones(ts):
    out = run_tool(ts, "get_elective_options", '{"slot": "ZZZ9XX"}')
    assert out.status == "validation_error" and "INF3XX" in out.note


def test_get_sections_lists_times_seats_and_what_is_in_the_timetable(ts):
    out = run_tool(ts, "get_sections", '{"code": "INF351"}')
    ids = {s["id"]: s for s in out.data["sections"]}
    assert ids["INF351-02P"]["seats_left"] == 1 and any(s["in_timetable"] for s in ids.values())
    assert run_tool(ts, "get_sections", '{"code": "INF451"}').status == "insufficient_data"


def test_get_sections_names_the_combinations_the_portal_accepts_and_whether_they_fit(ts):
    data = run_tool(ts, "get_sections", '{"code": "INF351"}').data
    assert data["bundles_total"] == len(data["bundles"]) == 5
    assert data["bundles"][0] == {"sections": ["INF351-03N", "INF351-03P"], "seats_left": 9, "fits": True,
                                  "current": True, "pinned": False}
    assert all(set(b["sections"]) <= {s["id"] for s in data["sections"]} for b in data["bundles"])


def test_set_preferences_normalizes_times_and_reports_the_timetable(ts):
    out = run_tool(ts, "set_preferences", '{"earliest_start": {"time": "10", "hard": true}}')
    assert out.status == "ok" and out.data["preferences"]["earliest_start"] == {"time": "10:00", "hard": True}
    assert out.data["timetable"]["earliest_start"] >= "10:00"


def test_set_preferences_with_an_unreadable_time_is_refused(ts):
    out = run_tool(ts, "set_preferences", '{"earliest_start": {"time": "late"}}')
    assert out.status == "validation_error"


def test_get_alternatives_then_select(ts):
    out = run_tool(ts, "get_alternatives", "{}")
    assert out.status == "ok" and out.data["alternatives"] and out.card.kind == "alternatives"
    chosen = out.data["alternatives"][-1]["id"]
    picked = run_tool(ts, "select_alternative", json.dumps({"alternative_id": chosen}))
    assert picked.status == "ok" and picked.view.can_undo
    assert picked.view.last_step.actor == "assistant"  # the history says who did it
    assert run_tool(ts, "select_alternative", '{"alternative_id": "Z"}').status == "validation_error"


def test_refresh_seats_and_finalize_in_a_preview_term_say_there_is_nothing_to_do():
    with SessionLocal() as db:
        preview = make_ts(db, term="s6")
        assert run_tool(preview, "refresh_seats", "{}").status == "insufficient_data"
        assert run_tool(preview, "finalize_plan", "{}").status == "validation_error"


def test_refresh_seats_reports_the_seat_changes_the_core_found():
    class Drifted(DemoLoader):
        """The portal moved a section to no seats since the cache was filled."""

        def __call__(self, refresh):
            data = super().__call__(refresh)
            for course in data.courses.values():
                for s in course.sections:
                    if refresh and s.id == "INF351-02P":
                        s.seats_left = 0
            return data

    with SessionLocal() as db:
        env = make_env(db)
        env.loader = Drifted()
        ts = TurnState(env, "s5", "en")
        ts.current_view()
        out = run_tool(ts, "refresh_seats", "{}")
        assert out.status == "ok" and out.data["changes"] == [{"section": "INF351-02P", "before": 1, "after": 0}]
        assert "Seats changed: INF351-02P: 0." in ts.sentences


def test_finalize_asks_before_it_builds_with_warnings(ts):
    out = run_tool(ts, "finalize_plan", "{}")
    assert out.status == "ok" and out.data["status"] == "needs_confirmation"
    assert ts.question.purpose == "confirm" and ts.question.ref == "finalize"
    assert ts.service.view("s5").final is None


def test_finalize_builds_the_checklist_when_nothing_is_open(ts):
    run_tool(ts, "edit_plan", json.dumps({"electives": [{"slot": "INF3XX", "code": "INF361"},
                                                         {"slot": "HUM3XX", "code": "HUM352"}]}))
    out = run_tool(ts, "finalize_plan", "{}")
    assert out.data["status"] == "done" and out.card.kind == "checklist"
    assert ts.service.view("s5").final is not None


def test_undo_tells_the_student_what_was_undone_in_their_language():
    with SessionLocal() as db:
        ts = make_ts(db, lang="ru")
        run_tool(ts, "edit_plan", '{"add": ["INF271"]}')
        out = run_tool(ts, "undo_last_change", "{}")
        assert out.data["undone"] == "+INF271" and "Откатил: добавлен INF271." in ts.sentences


def test_undo_with_nothing_to_undo_is_a_validation_error(ts):
    assert run_tool(ts, "undo_last_change", "{}").status == "validation_error"


def test_one_turn_is_one_undo_step(ts):
    run_tool(ts, "edit_plan", '{"add": ["INF271"]}')
    run_tool(ts, "set_preferences", '{"free_days": [{"day": "fri", "hard": true}]}')
    run_tool(ts, "edit_plan", '{"electives": [{"slot": "INF3XX", "code": "INF361"}]}')
    run_tool(ts, "undo_last_change", "{}")
    view = ts.service.view("s5")
    assert [c.code for c in view.courses] == ["INF351", "INF352", "MAT351"] and not view.preferences.free_days
    assert not view.can_undo


def test_a_student_click_during_the_turn_is_reported_not_overwritten(ts):
    ts.service.apply("s5", [ChooseElectiveOp(slot="INF3XX", code="INF372")], "student", None, "click-1")
    out = run_tool(ts, "edit_plan", '{"add": ["INF271"]}')  # the turn still believes in version 0
    assert out.status == "validation_error" and "student changed the plan" in out.note
    assert out.data["plan"]["version"] == 1
    assert "INF271" not in [c.code for c in ts.service.view("s5").courses]
    assert run_tool(ts, "edit_plan", '{"add": ["INF271"]}').status == "ok"  # now it works on the newest plan


def test_ask_question_builds_the_options_on_the_server(ts):
    out = run_tool(ts, "ask_question", json.dumps({"purpose": "choose_elective", "ref": "INF3XX", "title": "Какой?"}))
    ids = [o["id"] for o in out.data["options"]]
    assert ids[0] == "INF361" and "INF372" in ids  # ranked by the rules, not invented
    nothing = run_tool(ts, "ask_question", json.dumps({"purpose": "choose_alternative", "title": "Какой?"}))
    assert nothing.status == "validation_error"  # there are no alternatives yet
    labels = run_tool(ts, "ask_question", json.dumps({"purpose": "choose_term", "title": "x",
                                                       "options": [{"label": "a"}, {"label": "b"}]}))
    assert labels.status == "validation_error" and "clarify" in labels.note


def test_pick_section_offers_only_compatible_sections(ts):
    q = questions.build(ts, "pick_section", "INF351:practice")
    assert {o.id for o in q.options} <= {"INF351-01P", "INF351-02P", "INF351-03P", "INF351-04P"}
    assert any(o.id == "INF351-03P" for o in q.options)


def test_a_wish_that_cannot_be_met_gets_its_relax_question_from_the_server():
    with SessionLocal() as db:
        ts = make_ts(db, overlay="friday_trap")
        out = execute(ts, 'c', "set_preferences", '{"free_days": [{"day": "fri", "hard": true}]}')
        assert out.data["diagnostics"]["relaxations"] and "question_shown" in out.data
        assert ts.question.purpose == "relax" and ts.question.options
        server_made = ts.question
        # the model asking it too does not make a second question: the turn still has one, with the model's wording
        execute(ts, 'c', "ask_question", json.dumps({"purpose": "relax", "title": "Чем уступим?"}))
        assert ts.question.purpose == "relax" and ts.question.options == server_made.options
        assert ts.question.title == "Чем уступим?"


def test_the_relax_question_lapses_when_a_later_change_builds_the_timetable():
    with SessionLocal() as db:
        ts = make_ts(db, overlay="friday_trap")
        execute(ts, 'c', "set_preferences", '{"free_days": [{"day": "fri", "hard": true}]}')
        assert ts.question.purpose == "relax"
        execute(ts, 'c', "set_preferences", '{"free_days": [{"day": "fri", "hard": false}]}')
        assert ts.question is None


def test_the_server_does_not_replace_a_question_the_turn_already_asks():
    with SessionLocal() as db:
        ts = make_ts(db, overlay="friday_trap")
        execute(ts, 'c', "ask_question", json.dumps({"purpose": "choose_term", "title": "Какой семестр?"}))
        execute(ts, 'c', "set_preferences", '{"free_days": [{"day": "fri", "hard": true}]}')
        assert ts.question.purpose == "choose_term"


def test_a_refused_locked_course_gets_its_card_even_when_the_answer_names_nothing(ts):
    out = run_tool(ts, "edit_plan", '{"add": ["INF451"]}')
    assert out.status == "validation_error" and out.data["items"][0]["reason"] == "not_eligible"
    shown = cards.select(ts, Counter(), False, [])  # no sentence relied on anything, none named INF451
    assert [(c.kind, c.ref) for c in shown] == [("locked", "INF451")]
    assert [m["code"] for m in shown[0].data["missing"]] == ["INF351"]


def test_get_sections_of_a_course_in_the_plan_gets_the_pick_section_question(ts):
    out = run_tool(ts, "get_sections", '{"code": "INF351"}')
    assert ts.question.purpose == "pick_section" and ts.question.ref == "INF351:practice"
    assert "question_shown" in out.data and "question_shown" not in out.card.data
    assert out.card.kind == "sections"


def test_get_sections_asks_nothing_for_a_course_outside_the_plan_or_when_a_question_is_open(ts):
    run_tool(ts, "get_sections", '{"code": "INF372"}')  # an elective option, not in the plan
    assert ts.question is None
    run_tool(ts, "edit_plan", '{"remove": ["INF351"]}')  # asks to confirm
    run_tool(ts, "get_sections", '{"code": "INF351"}')
    assert ts.question.purpose == "confirm"


def test_get_course_gives_only_counts_of_sections(ts):
    data = run_tool(ts, "get_course", '{"code": "INF351"}').data
    assert set(data["sections"]) == {"lectures", "practices", "labs", "with_seats", "seats_left"}
    assert ts.question is None  # sections details and their question belong to get_sections


def test_show_attaches_a_card_the_student_asked_for(ts):
    out = run_tool(ts, "show", '{"kind": "record"}')
    assert out.explicit and out.card.kind == "record"
    assert run_tool(ts, "show", '{"kind": "course"}').status == "validation_error"  # needs a code
    assert run_tool(ts, "show", '{"kind": "checklist"}').status == "insufficient_data"


def test_a_registered_section_that_stays_unknown_does_not_move_the_version():
    """The plan of a registered course whose section is unknown settles: reading it keeps its version, so a turn
    works on it, and a real change by the student is still reported."""
    with SessionLocal() as db:
        ts = make_ts(db, overlay="add_drop")
        assert [i.code for i in ts.view.issues if i.code == "registered_section_unknown"]
        assert ts.current_view().version == ts.current_view().version == ts.version
        out = run_tool(ts, "edit_plan", '{"electives": [{"slot": "INF3XX", "code": "INF361"}]}')
        assert out.status == "ok" and out.data["items"][0]["status"] == "applied"
        ts.service.apply("s5", [ChooseElectiveOp(slot="HUM3XX", code="HUM352")], "student", None, "click")
        assert run_tool(ts, "edit_plan", '{"add": ["INF271"]}').status == "validation_error"


def test_a_refused_time_is_named_by_what_the_student_wrote(ts):
    from bytan.assistant import templates
    from bytan.schemas import OpResult, SetPreferencesOp, TimeInput
    op = SetPreferencesOp(earliest_start=TimeInput(time="late"))
    result = OpResult(op="set_preferences", ref="earliest_start", status="rejected", reason="invalid_time")
    assert "late" in templates.render_op("en", op, result)


def test_codes_are_read_in_any_case_and_the_schema_has_no_null_alternatives(ts):
    assert run_tool(ts, "edit_plan", '{"add": [" inf271 "]}').data["items"][0]["ref"] == "INF271"
    for entry in openai_tools():
        assert '"null"' not in json.dumps(entry), entry["function"]["name"]


# ---------- planner core follow-ups ----------

def test_the_turns_today_is_the_one_the_plan_context_carries(ts):
    assert ts.today() == ts.ctx().today
    assert ts.today() == DemoLoader()(False).today  # the demo pins it; no clock involved


def test_a_set_preferences_step_in_the_history_names_the_wishes_it_changed():
    from bytan.plan_service import PlanService
    with SessionLocal() as db:
        env = make_env(db)
        service = PlanService(db, env.account, env.loader, env.clock)
        out = service.apply("s5", [SetPreferencesOp(free_days=[FreeDayPref(day="fri", hard=True)], earliest_start=TimeInput(time="10"))],
                            "assistant", None)
        assert [(r.op, r.status) for r in out.results] == [("set_preferences", "applied")]
        step = service.view("s5").last_step
        assert [(i.code, i.params) for i in step.items] == [
            ("set_preferences", {"free_days": "fri:hard", "earliest_start": "10:00"})]



def _ts_on(db, change):
    """A turn state whose demo data gets `change` on every load."""
    env, demo = make_env(db), DemoLoader()

    def load(refresh: bool):
        data = demo(refresh)
        change(data)
        return data

    env.loader = load
    ts = TurnState(env, "s5", "en")
    ts.current_view()
    return ts


def test_a_study_plan_row_with_no_course_record_has_no_data_rather_than_zero_sections():
    with SessionLocal() as db:
        ts = _ts_on(db, lambda data: data.courses.pop("INF484"))
        out = run_tool(ts, "get_course", '{"code": "INF484"}')
        assert (out.data["status"], out.data["reason_code"], out.data["sections"]) == ("no_data", "no_course_data", None)
        assert (out.card.kind, out.card.data["sections"]) == ("course", None)
        assert ts.facts.courses["INF484"].verdict == "neutral"


def test_an_option_the_portal_does_not_offer_is_not_shown_as_locked():
    def unoffer(data):
        for options in data.elective_options.values():
            for option in options or []:
                option.available = option.available and option.code != "INF373"

    with SessionLocal() as db:
        ts = _ts_on(db, unoffer)
        out = run_tool(ts, "get_course", '{"code": "INF373"}')
        assert (out.data["status"], out.data["reason_code"]) == ("no_sections", "option_unavailable")
        assert out.data["prerequisite_chain"] == [] and out.card.kind == "course"
        assert ts.facts.courses["INF373"].verdict == "neutral"
