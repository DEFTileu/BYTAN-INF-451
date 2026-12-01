"""A turn reads the stored plan once where one read answers: the first view with its context, and a course search."""

import pytest

from bytan.assistant.runtime import TurnState
from bytan.assistant.tools_v2 import _status, run_tool
from bytan.db import SessionLocal
from bytan.plan_service import PlanService
from tests.assistant_v2 import make_env, make_ts


@pytest.fixture
def plan_reads(monkeypatch):
    reads: list[str] = []
    row = PlanService._row

    def counted(self, term_id):
        reads.append(term_id)
        return row(self, term_id)

    monkeypatch.setattr(PlanService, "_row", counted)
    return reads


def test_the_first_view_reads_the_plan_once_and_brings_its_context(plan_reads):
    with SessionLocal() as db:
        ts = TurnState(make_env(db), "s5", "en")
        ts.current_view()
        ts.ctx()
        assert plan_reads == ["s5"]


def test_find_courses_judges_every_course_outside_the_plan_on_one_read(plan_reads):
    with SessionLocal() as db:
        ts = make_ts(db, overlay="add_drop", term="s6")
        plan_reads.clear()
        found = run_tool(ts, "find_courses", '{"query": "INF45", "scope": "curriculum"}').data["matches"]
        assert plan_reads == ["s6"]
        outside = [m for m in found if not m["in_plan"]]
        assert len(outside) > 1
        for m in outside:
            assert m["status"] == _status(ts.service.course("s6", m["code"]))


def test_find_courses_within_the_plan_reads_no_plan(plan_reads):
    with SessionLocal() as db:
        ts = make_ts(db)
        plan_reads.clear()
        found = run_tool(ts, "find_courses", '{"query": "MAT351", "scope": "plan"}').data["matches"]
        assert [m["code"] for m in found] == ["MAT351"] and plan_reads == []


def test_refreshing_the_view_after_reload_picks_up_new_seat_data(plan_reads):
    with SessionLocal() as db:
        ts = make_ts(db)
        code, section = next((code, course.sections[0]) for code, course in ts.ctx().courses.items() if course.sections)
        seats = 0 if section.seats_left else 1
        ts.env.loader.seats[section.id] = seats
        ts.reload()
        plan_reads.clear()
        ts.current_view()
        assert ts.ctx().courses[code].sections[0].seats_left == seats
        assert plan_reads == ["s5"]
