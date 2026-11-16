from types import SimpleNamespace

import pytest

from bytan.domain.plan import build_view
from bytan.plan_service import context_from, semester_of
from tests.planner_data import AUGUST, NOW, FixtureData, fresh_state, graded_history, row, sem5_rows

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


# ---------- planner core follow-ups ----------

def test_context_from_carries_the_data_today_to_the_plan_context():
    from datetime import date
    assert context_from(FixtureData(), ACCOUNT, "s5").today == AUGUST
    undated = context_from(FixtureData(today=None), ACCOUNT, "s5")
    assert undated.today == date.today()


def test_describe_op_names_each_wish_a_set_preferences_op_changes():
    from bytan.plan_service import describe_op
    from bytan.schemas import FreeDayPref, SetPreferencesOp, TimeInput
    op = SetPreferencesOp(
        free_days=[FreeDayPref(day="fri", hard=True), FreeDayPref(day="mon")],
        earliest_start=TimeInput(time="10", hard=True), latest_end=TimeInput(time="16.30"), minimize_gaps=False,
        avoid_instructors=["A", "B"], interests=["ai_ml"], clear=["prefer_instructors"])
    item = describe_op(op)
    assert item.code == "set_preferences"
    assert item.params == {
        "free_days": "fri:hard,mon", "earliest_start": "10:00", "earliest_start_hard": "true", "latest_end": "16:30",
        "minimize_gaps": "false", "avoid_instructors": "A,B", "interests": "ai_ml", "clear": "prefer_instructors"}
    assert describe_op(SetPreferencesOp(minimize_gaps=True)).params == {"minimize_gaps": "true"}


def test_describe_op_of_a_repair_names_the_sections_from_the_proposal_held_in_the_state():
    from bytan.plan_service import describe_op
    from bytan.schemas import DismissRepairOp, RepairProposal
    proposal = RepairProposal(id="p1", base_section_ids=[], section_ids=[], replaced={"A-01": ["B-02", "B-01"]}, reasons={})
    state = fresh_state().model_copy(update={"repair": proposal})
    item = describe_op(DismissRepairOp(proposal_id="p1"), state)
    assert (item.code, item.params) == ("dismiss_repair", {"proposal": "p1", "replaced": "A-01", "with": "B-01,B-02"})
    assert describe_op(DismissRepairOp(proposal_id="p1"), state.model_copy(update={"repair": None})).params == {"proposal": "p1"}
    assert describe_op(DismissRepairOp(proposal_id="p2"), state).params == {"proposal": "p2"}  # another proposal: nothing named
    assert describe_op(DismissRepairOp(proposal_id="p1")).params == {"proposal": "p1"}


def test_step_text_reads_the_new_params():
    from bytan.domain.plan import step_text
    from bytan.schemas import StepItem
    assert step_text(StepItem(code="set_preferences", params={"free_days": "fri"})) == "preferences: free_days fri"
    assert step_text(StepItem(code="set_preferences")) == "preferences"
    assert step_text(StepItem(code="apply_repair", params={"replaced": "A-01"})) == "replace A-01"
    assert step_text(StepItem(code="apply_repair")) == "replace sections"


def test_apply_repair_records_a_history_step_naming_the_sections_of_the_proposal_it_cleared():
    from bytan.db import SessionLocal
    from bytan.plan_service import PlanService
    from bytan.schemas import ChooseElectiveOp, PinOp
    from tests.assistant_v2 import make_env
    with SessionLocal() as db:
        env = make_env(db)
        service = PlanService(db, env.account, env.loader)
        service.apply("s5", [ChooseElectiveOp(slot="INF3XX", code="INF361"), PinOp(section_id="INF361-01P")], "student", None, "s")
        service.finalize("s5", True)
        env.loader.seats["INF361-01P"] = 0
        proposal = service.refresh_seats("s5").view.repair
        assert proposal is not None and proposal.replaced
        view = service.apply_repair("s5", proposal.id).view
        assert view.repair is None  # the proposal is gone from the plan, yet the step still names it
        item = view.last_step.items[0]
        assert item.code == "apply_repair"
        assert item.params["proposal"] == proposal.id
        assert item.params["replaced"] == ",".join(proposal.replaced)
        assert item.params["with"] == ",".join(sorted({s for new in proposal.replaced.values() for s in new}))
