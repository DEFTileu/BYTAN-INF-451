from types import SimpleNamespace

import pytest

from bytan.domain.plan import build_view
from bytan.plan_service import context_from, semester_of
from tests.planner_data import NOW, FixtureData, fresh_state, graded_history, row, sem5_rows

ACCOUNT = SimpleNamespace(program="", year=3, credit_limit=21, source="email")


def test_context_from_builds_the_student_and_the_term_from_the_rows():
    rows = graded_history() + [row("INF271", 5, ip=True), row("INF351", 5, choosable=True)]
    ctx = context_from(FixtureData(rows=rows), ACCOUNT, "s5")
    assert ctx.term.term_id == "s5" and ctx.term.mode == "live" and ctx.term.source == "demo"
    assert (ctx.term.season, ctx.term.year) == ("fall", 2027)  # "today" comes from the data, not the clock
    assert ctx.student.program == "Information Systems" and ctx.student.credit_limit == 21
    assert "MAT101" in ctx.student.passed and ctx.student.in_progress == ["INF271"]
    assert not any(t["code"] == "INF271" and t["grade"] == "IP" for t in ctx.student.transcript)
    assert ctx.student.failed == {"INF271"}  # the old F stays in the record; the row is IP now
    assert [r.code for r in ctx.req.registered] == ["INF271"] and ctx.req.retakes == []
    assert ctx.seats_checked_at == NOW and ctx.elective_options[(5, "INF3XX")]


def test_context_from_marks_each_term_live_or_preview_and_the_source():
    sdu = SimpleNamespace(program="IS", year=None, credit_limit=18, source="sdu")
    data = FixtureData()
    live, preview = context_from(data, sdu, "s5"), context_from(data, sdu, "s6")
    assert (live.term.mode, preview.term.mode, live.term.source, live.credit_limit) == ("live", "preview", "sdu", 18)
    assert build_view(fresh_state("s6"), preview, NOW).timetable is None


def test_context_from_builds_a_plan_that_reads():
    ctx = context_from(FixtureData(rows=sem5_rows(selected="INF372")), ACCOUNT, "s5")
    view = build_view(fresh_state(), ctx, NOW)
    assert [c.code for c in view.courses] == ["INF351", "MAT351", "INF372"] and view.credits == 15


@pytest.mark.parametrize("bad", ["", "5", "s0", "s13", "sx", "S5 "])
def test_semester_of_rejects_anything_but_s1_to_s12(bad):
    with pytest.raises(ValueError):
        semester_of(bad)
