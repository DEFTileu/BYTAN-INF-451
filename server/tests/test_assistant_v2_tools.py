"""The 14 tools of assistant v2 (spec §8.3): arguments, envelopes, and what each does to the plan."""

import json

import pytest

from bytan.assistant import questions
from bytan.assistant.tools_v2 import TOOLS, envelope, openai_tools, run_tool
from bytan.db import SessionLocal
from bytan.schemas import ChooseElectiveOp
from tests.assistant_v2 import make_ts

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


def test_one_edit_with_several_items_reports_each(ts):
    out = run_tool(ts, "edit_plan", '{"add": ["INF271", "INF451"]}')
    assert out.status == "ok"
    assert [i["status"] for i in out.data["items"]] == ["applied", "rejected"]


def test_the_academic_record_has_no_per_course_grades(ts):
    out = run_tool(ts, "get_academic_record", "{}")
    assert set(out.data) == {"program", "year", "semesters_closed", "credits_earned", "gpa", "failed", "in_progress"}
    assert out.data["failed"] == ["INF271"] and out.data["semesters_closed"] == 4
    assert out.card.kind == "record"


def test_find_courses_reads_a_topic_in_russian_and_gives_the_slot(ts):
    out = run_tool(ts, "find_courses", json.dumps({"query": "машинное обучение"}))
    top = out.data["matches"][0]
    assert top["code"] == "INF361" and top["slot"] == "INF3XX" and top["status"] == "available"


def test_find_courses_by_code_in_the_plan(ts):
    out = run_tool(ts, "find_courses", '{"query": "MAT351", "scope": "plan"}')
    assert [m["code"] for m in out.data["matches"]] == ["MAT351"] and out.data["matches"][0]["in_plan"]


def test_get_course_explains_a_locked_course_with_its_chain(ts):
    out = run_tool(ts, "get_course", '{"code": "INF451"}')
    assert out.data["status"] == "locked" and out.data["missing"] == ["INF351"]
    assert out.data["prerequisite_chain"][0]["code"] == "INF351"
    assert out.card.kind == "locked"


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
    assert run_tool(ts, "select_alternative", '{"alternative_id": "Z"}').status == "validation_error"


def test_refresh_seats_and_finalize_in_a_preview_term_say_there_is_nothing_to_do():
    with SessionLocal() as db:
        preview = make_ts(db, term="s6")
        assert run_tool(preview, "refresh_seats", "{}").status == "insufficient_data"
        assert run_tool(preview, "finalize_plan", "{}").status == "validation_error"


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


def test_show_attaches_a_card_the_student_asked_for(ts):
    out = run_tool(ts, "show", '{"kind": "record"}')
    assert out.explicit and out.card.kind == "record"
    assert run_tool(ts, "show", '{"kind": "course"}').status == "validation_error"  # needs a code
    assert run_tool(ts, "show", '{"kind": "checklist"}').status == "insufficient_data"


def test_a_version_that_only_moves_by_itself_does_not_block_the_turn():
    """With a registered course whose section is unknown, every read of the plan bumps its version (a PlanService
    gap). The turn must still work on it, while a real change by the student is still reported."""
    with SessionLocal() as db:
        ts = make_ts(db, overlay="add_drop")
        assert [i.code for i in ts.view.issues if i.code == "registered_section_unknown"]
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
