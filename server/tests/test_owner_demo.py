"""The owner's study plan as a demo (BYTAN_DEMO_DATA=demo_owner.json): its shape, and the planner on it."""

from pathlib import Path

import pytest

from bytan import demo_v2
from bytan.db import SessionLocal
from bytan.domain.plan import slot_keys
from bytan.plan_service import PlanService
from bytan.schemas import ChooseElectiveOp
from tests.assistant_v2 import make_account

OWNER = Path(__file__).resolve().parents[1] / "bytan" / "data" / "demo_owner.json"
PICK = {"Elective 9": "INF363", "Elective 11": "INF452", "Elective 10": "INF412", "Elective 12": "INF416"}
PRIVATE = ["muf_sq_id", "prog_code", "prog_track", "prog_year", "lg_code", "sent_from", "endpoint", "params", "_action"]


@pytest.fixture
def owner(monkeypatch):
    monkeypatch.setattr(demo_v2, "DATA", OWNER)
    return demo_v2.load_demo()


def test_the_plan_has_55_rows_in_eight_semesters_and_inf381_in_progress(owner):
    assert len(owner.rows) == 55
    assert sorted({r.semester for r in owner.rows}) == list(range(1, 9))
    assert [(r.semester, r.in_progress) for r in owner.rows if r.code == "INF381"] == [(5, True)]


def test_the_semester_7_slot_offers_inf363_inf406_and_inf407(owner):
    open7 = [r for r in owner.rows if r.semester == 7 and r.is_slot and r.grade is None]
    key = next(k for k, r in slot_keys(open7).items() if r.slot_group.startswith("Elective 9"))
    assert [o.code for o in owner.elective_options[(7, key)]] == ["INF363", "INF406", "INF407"]


def test_every_option_and_choosable_course_has_a_lecture_and_free_seats(owner):
    options = {o.code for opts in owner.elective_options.values() if opts for o in opts}
    concrete = {r.code for r in owner.rows if r.choosable and not r.is_slot}
    assert options | concrete
    for code in options | concrete:
        assert any(s.kind == "lecture" for s in owner.courses[code].sections), code
    for course in owner.courses.values():
        ids = {s.id for s in course.sections}
        for s in course.sections:
            assert s.seats_left == s.capacity, s.id
            assert set(s.children) <= ids, s.id  # a lecture's children are its practices and labs


def test_the_file_carries_none_of_the_raw_fields(owner):
    text = OWNER.read_text()
    assert [word for word in PRIVATE if word in text] == []


def test_the_planner_reads_every_term_and_places_every_course_with_one_choice_per_slot(owner):
    with SessionLocal() as db:
        account = make_account(db)
        service = PlanService(db, account, lambda refresh: demo_v2.load_demo())
        for term in service.terms().terms:
            service.view(term.term_id)
        open7 = [r for r in owner.rows if r.semester == 7 and r.is_slot and r.grade is None]
        ops = [ChooseElectiveOp(slot=k, code=PICK[r.slot_group.split(" (")[0]]) for k, r in slot_keys(open7).items()]
        out = service.apply("s7", ops, "student", None, "owner-demo")
        assert [r.status for r in out.results] == ["applied"] * len(ops)
        assert out.view.unplaced == [] and out.view.timetable is not None
