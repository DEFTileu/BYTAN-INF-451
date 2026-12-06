"""The owner's study plan as a demo (BYTAN_DEMO_DATA=demo_owner.json): its shape, and the planner on it."""

from pathlib import Path

import pytest

from bytan import demo_v2
from bytan.db import SessionLocal
from bytan.domain.plan import slot_keys
from bytan.plan_service import PlanService
from bytan.schemas import ChooseElectiveOp, PinOp
from tests.assistant_v2 import make_account

OWNER = Path(__file__).resolve().parents[1] / "bytan" / "data" / "demo_owner.json"
PICK = {"Elective 2": "CSS216", "General education elective": "MDE162", "Elective 3": "INF345", "Elective 4": "INF376"}
REAL = {  # the owner's Fall 2026 timetable: section -> (day, start, end, room)
    "MDE162-08P": ("mon", "08:30", "09:20", "H 202"), "MDE162-03N": ("tue", "11:30", "13:20", "D113"),
    "MDE154-07N": ("mon", "09:30", "10:20", "VR 68"), "CSS280-02P": ("mon", "18:30", "19:20", "VR 93"),
    "INF451-04N": ("tue", "08:30", "09:20", "I 301"), "INF451-15P": ("thu", "11:30", "13:20", "F304"),
    "INF376-03N": ("tue", "09:30", "11:20", "I 202"), "INF376-06P": ("thu", "10:30", "11:20", "F305"),
    "INF345-01N": ("tue", "14:30", "16:20", "VR 10"), "INF345-02P": ("tue", "16:30", "17:20", "VR 100"),
    "CSS216-01N": ("thu", "14:30", "16:20", "I 310, I 311"), "CSS216-02P": ("thu", "16:30", "17:20", "F204"),
}
SECTIONS = set(REAL)
PRIVATE = ["muf_sq_id", "prog_code", "prog_track", "prog_year", "lg_code", "sent_from", "endpoint", "params", "_action"]


@pytest.fixture
def owner(monkeypatch):
    monkeypatch.setattr(demo_v2, "DATA", OWNER)
    return demo_v2.load_demo()


def test_the_plan_has_55_rows_in_eight_semesters_with_mde153_in_progress_and_inf451_in_semester_5(owner):
    assert len(owner.rows) == 55
    assert sorted({r.semester for r in owner.rows}) == list(range(1, 9))
    assert [(r.semester, r.in_progress) for r in owner.rows if r.code == "MDE153"] == [(5, True)]
    assert [r.semester for r in owner.rows if r.code == "INF451"] == [5]
    assert not [r for r in owner.rows if r.code == "INF381"]


def test_the_file_carries_none_of_the_raw_fields(owner):
    text = OWNER.read_text()
    assert [word for word in PRIVATE if word in text] == []


def test_fall_2026_is_the_live_default_term_and_semester_6_a_preview(owner):
    with SessionLocal() as db:
        terms = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo()).terms()
    assert terms.default_term_id == "s5"
    assert [t.term_id for t in terms.terms] == ["s5", "s6"]
    s5, s6 = terms.terms
    assert (s5.label, s5.mode, s6.mode) == ("Fall 2026 \u00b7 Semester 5", "live", "preview")


def test_the_owner_rebuilds_his_timetable_from_the_twelve_real_sections(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        before = service.view("s5")
        by_source = {}
        for c in before.courses:
            by_source.setdefault(c.source, set()).add(c.code)
        assert {"CSS280", "INF451", "MDE154"} <= by_source["mandatory"]
        assert "MDE153" in by_source["registered"]
        open5 = [r for r in owner.rows if r.semester == 5 and r.is_slot and r.grade is None]
        ops = [ChooseElectiveOp(slot=k, code=PICK[r.slot_group]) for k, r in slot_keys(open5).items()]
        assert len(ops) == 4
        # Each elective now has several sections, so the owner's own are pinned.
        ops += [PinOp(section_id=sid) for sid in sorted(SECTIONS) if sid.split("-")[0] in PICK.values()]
        out = service.apply("s5", ops, "student", None, "owner-demo")
        assert [r.status for r in out.results] == ["applied"] * len(ops)
        assert out.view.unplaced == []
        assert out.view.timetable is not None and set(out.view.timetable.section_ids) == SECTIONS


def test_mde153_offers_the_fall_2026_lecture_sections_so_the_student_can_correct_his_own(owner):
    sections = owner.courses["MDE153"].sections
    assert len(sections) == 19 and {s.kind for s in sections} == {"lecture"}
    assert all(s.instructor.startswith("Teacher ") and len(s.slots) == 1 for s in sections)
    assert any(s.seats_left == 0 for s in sections) and any(s.seats_left > 0 for s in sections)


def test_the_owners_twelve_sections_keep_their_real_times_and_have_free_seats(owner):
    by_id = {s.id: s for c in owner.courses.values() for s in c.sections}
    assert SECTIONS <= set(by_id)
    for sid in SECTIONS:
        s = by_id[sid]
        assert 0 < s.seats_left <= s.capacity, sid
        assert [(m.weekday, m.start, m.end, m.room) for m in s.slots] == [REAL[sid]], sid
    for c in owner.courses.values():
        for s in c.sections:
            assert 0 <= s.seats_left <= s.capacity, s.id
    assert owner.courses["CSS280"].links_known is False
    assert owner.courses["INF451"].links_known is True


def test_elective_3_has_a_locked_option_while_elective_2_stays_open(owner):
    with SessionLocal() as db:
        service = PlanService(db, make_account(db), lambda refresh: demo_v2.load_demo())
        e2 = service.electives("s5", "INF3XX")
        e3 = service.electives("s5", "XXXXXX")
    assert set(o.code for o in e2.ranked) == {"INF347", "CSS216", "INF304", "INF316"}
    assert e2.unavailable == []
    assert [o.code for o in e3.unavailable] == ["CSS365"]
    locked = e3.unavailable[0]
    assert locked.eligible is False
    assert locked.reason_code == "missing_prereq"
    assert locked.params == {"missing": "INF347"}
