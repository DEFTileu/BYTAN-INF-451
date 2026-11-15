"""The semester plan over HTTP: storage, versions, history, and the routes of spec §7.3, on a fixture data source."""

import pytest
from sqlalchemy import select

from bytan.db import Account, SemesterPlanHistoryRow, SemesterPlanRow, SessionLocal
from bytan.main import app
from bytan.plan_service import PlanError
from bytan.routes.plan import curriculum_loader
from tests.planner_data import FixtureData, graded_history, row, sem5_rows


class Loader:
    """Stands in for the SDU adapter and the demo: hands out `data` and remembers whether a refresh was forced."""

    def __init__(self, data):
        self.data, self.refreshes, self.cached = data, [], None

    def __call__(self, refresh):
        self.refreshes.append(refresh)
        if not refresh and self.cached is not None:
            return self.cached  # what the caches still hold before a forced refresh
        return self.data


@pytest.fixture
def loader(signed_in):
    source = Loader(FixtureData())
    app.dependency_overrides[curriculum_loader] = lambda: source
    yield source
    app.dependency_overrides.pop(curriculum_loader, None)


def ops(client, version, *body, term="s5"):
    return client.post(f"/api/plan/ops?term={term}", json={"expected_version": version, "ops": list(body)})


def rows_where(model, **filters):
    with SessionLocal() as db:
        return db.scalars(select(model).filter_by(**filters)).all()


def test_plan_routes_need_a_signed_in_account(client):
    for call in (client.get("/api/terms"), client.get("/api/plan"), client.post("/api/plan/undo"),
                 client.put("/api/plan/checklist", json={"done": []}),
                 client.post("/api/plan/ops", json={"expected_version": 0, "ops": [{"op": "pin", "section_id": "X"}]})):
        assert call.status_code == 401


def test_without_a_data_source_the_plan_answers_503_and_the_old_routes_still_work(signed_in):
    def unavailable():
        def load(refresh):
            raise PlanError(503, "plan_data_unavailable", "not yet")
        return load

    app.dependency_overrides[curriculum_loader] = unavailable
    try:
        response = signed_in.get("/api/plan")
        assert response.status_code == 503 and response.json()["error"] == "plan_data_unavailable"
    finally:
        app.dependency_overrides.pop(curriculum_loader, None)
    assert signed_in.post("/api/plan/check", json={"section_ids": []}).status_code == 200


def test_terms_list_the_default_and_the_next_semester(signed_in, loader):
    body = signed_in.get("/api/terms").json()
    assert body["default_term_id"] == "s5"
    assert [(t["term_id"], t["mode"], t["is_default"]) for t in body["terms"]] == [("s5", "live", True), ("s6", "preview", False)]


def test_first_read_creates_the_plan_builds_the_timetable_and_stores_it(signed_in, loader):
    view = signed_in.get("/api/plan").json()  # no ?term=: the default one
    assert view["term"]["term_id"] == "s5" and view["version"] == 0 and view["stage"] == "courses"
    assert [c["code"] for c in view["courses"]] == ["INF351", "MAT351"]
    assert view["timetable"]["section_ids"] and view["can_undo"] is False
    stored = rows_where(SemesterPlanRow)
    assert [(r.term_id, r.version) for r in stored] == [("s5", 0)]
    assert signed_in.get("/api/plan?term=s5").json()["timetable"]["section_ids"] == view["timetable"]["section_ids"]
    assert len(rows_where(SemesterPlanRow)) == 1


def test_ops_change_the_plan_check_the_version_and_return_the_diff(signed_in, loader):
    version = signed_in.get("/api/plan?term=s5").json()["version"]
    result = ops(signed_in, version, {"op": "choose_elective", "slot": "INF3XX", "code": "INF361"}, {"op": "add", "code": "INF271"},
                 {"op": "add", "code": "INF451"})
    assert result.status_code == 200
    body = result.json()
    assert [r["status"] for r in body["results"]] == ["applied", "applied", "rejected"]
    assert body["results"][2]["reason"] == "not_eligible"
    assert body["diff"]["courses_added"] == ["INF271", "INF361"] and body["diff"]["credits_after"] == 20
    assert any(s.startswith("INF361") for s in body["diff"]["sections_added"])
    assert body["view"]["version"] == version + 1 and body["view"]["can_undo"] is True
    assert body["view"]["last_step"] == {"actor": "student", "summary": "INF3XX=INF361; +INF271", "items": [
        {"code": "choose_elective", "params": {"slot": "INF3XX", "code": "INF361"}}, {"code": "add", "params": {"code": "INF271"}}]}

    stale = ops(signed_in, version, {"op": "skip_slot", "slot": "INF3XX"})
    assert stale.status_code == 409
    conflict = stale.json()
    assert conflict["error"] == "version_conflict" and conflict["view"]["version"] == version + 1
    assert "INF361" in [c["code"] for c in conflict["view"]["courses"]]  # nothing was applied


def test_a_rejected_batch_changes_nothing_and_writes_no_history(signed_in, loader):
    result = ops(signed_in, 0, {"op": "add", "code": "INF451"}).json()
    assert result["view"]["version"] == 0 and result["view"]["can_undo"] is False
    assert rows_where(SemesterPlanHistoryRow) == []


def test_undo_comes_from_storage_in_a_later_request_and_the_history_keeps_20(signed_in, loader):
    version = 0
    for i in range(23):
        day = ["fri", "mon", "tue"][i % 3]
        version = ops(signed_in, version, {"op": "set_preferences", "free_days": [{"day": day, "hard": i % 2 == 0}]}
                      ).json()["view"]["version"]
    assert len(rows_where(SemesterPlanHistoryRow)) == 20
    undone = signed_in.post("/api/plan/undo?term=s5").json()
    assert undone["view"]["version"] == version + 1 and undone["view"]["can_undo"] is True
    assert len(rows_where(SemesterPlanHistoryRow)) == 19
    empty = signed_in.post("/api/plan/undo?term=s6")
    assert empty.status_code == 409 and empty.json()["error"] == "nothing_to_undo"


def test_plans_of_different_terms_do_not_mix(signed_in, loader):
    ops(signed_in, 0, {"op": "add", "code": "INF271"}, term="s5")
    s6 = signed_in.get("/api/plan?term=s6").json()
    assert s6["term"]["term_id"] == "s6" and s6["term"]["mode"] == "preview" and s6["timetable"] is None
    assert "INF271" not in [c["code"] for c in s6["courses"]]
    assert sorted(r.term_id for r in rows_where(SemesterPlanRow)) == ["s5", "s6"]
    assert signed_in.get("/api/plan?term=s9").status_code == 404
    assert signed_in.get("/api/plan?term=nope").json()["error"] == "unknown_term"


def test_alternatives_select_finalize_and_the_checklist(signed_in, loader):
    ops(signed_in, 0, {"op": "choose_elective", "slot": "INF3XX", "code": "INF361"})
    alts = signed_in.post("/api/plan/alternatives?term=s5").json()
    assert len(alts["alternatives"]) >= 2 and alts["alternatives"][0]["meetings"] and alts["alternatives"][0]["metrics"]
    assert alts["version"] == 1  # offering options is not a change
    other = next(a for a in alts["alternatives"] if a["section_ids"] != alts["timetable"]["section_ids"])
    chosen = signed_in.post("/api/plan/select?term=s5", json={"alternative_id": other["id"], "expected_version": 1}).json()
    assert chosen["results"][0]["status"] == "applied" and chosen["view"]["version"] == 2
    assert chosen["view"]["timetable"]["section_ids"] == other["section_ids"]
    assert signed_in.post("/api/plan/select?term=s5", json={"alternative_id": "Z"}).json()["results"][0]["reason"] == "unknown_alternative"

    done = signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": False}).json()  # no warnings to confirm
    assert loader.refreshes[-1] is True  # 'done' always takes seats past every cache
    assert done["result"]["status"] == "done" and done["view"]["stage"] == "final"
    assert signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": False, "expected_version": 0}).status_code == 409
    rows = done["result"]["final"]["rows"]
    ticked = signed_in.put("/api/plan/checklist?term=s5", json={"done": [rows[0]["section_id"], "NOPE-01N"]}).json()
    assert ticked["final"]["done"] == [rows[0]["section_id"]] and ticked["version"] == done["view"]["version"]
    undone = signed_in.post("/api/plan/undo?term=s5").json()["view"]  # the checklist and its tick survive an undo
    assert undone["final"]["done"] == [rows[0]["section_id"]]


def test_refresh_forces_seats_and_offers_a_replacement_for_a_full_section(signed_in, loader):
    ops(signed_in, 0, {"op": "choose_elective", "slot": "INF3XX", "code": "INF361"})
    signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": True})
    view = signed_in.get("/api/plan?term=s5").json()
    practice = next(i for i in view["timetable"]["section_ids"] if i.startswith("INF361-") and i.endswith("P"))
    for c in loader.data.courses.values():
        for s in c.sections:
            if s.id == practice:
                s.seats_left = 0
    loader.cached = FixtureData()  # the cache still shows the old seats
    result = signed_in.post("/api/plan/refresh?term=s5").json()
    refreshed = result["view"]
    assert result["changed"][0]["section_id"] == practice and result["changed"][0]["seats_after"] == 0
    assert result["changed"][0]["seats_before"] > 0 and len(result["changed"]) == 1
    loader.cached = None
    assert loader.refreshes[-1] is True
    assert refreshed["repair"]["reasons"] == {practice: "full"}
    assert "section_full" in [i["code"] for i in refreshed["issues"]]
    applied = signed_in.post("/api/plan/repair?term=s5", json={"proposal_id": refreshed["repair"]["id"],
                                                                "expected_version": refreshed["version"]}).json()
    assert applied["results"][0]["status"] == "applied" and practice not in applied["view"]["timetable"]["section_ids"]
    assert applied["view"]["repair"] is None and applied["view"]["final"]["outdated"] is False
    assert signed_in.post("/api/plan/repair?term=s5", json={"proposal_id": "r-old"}).json()["results"][0]["reason"] == "stale_proposal"


def test_declining_a_replacement_keeps_the_timetable_and_done_asks_instead(signed_in, loader):
    ops(signed_in, 0, {"op": "choose_elective", "slot": "INF3XX", "code": "INF361"})
    signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": True})
    before = signed_in.get("/api/plan?term=s5").json()
    practice = next(i for i in before["timetable"]["section_ids"] if i.startswith("INF361-") and i.endswith("P"))
    for c in loader.data.courses.values():
        for s in c.sections:
            if s.id == practice:
                s.seats_left = 0
    proposal = signed_in.post("/api/plan/refresh?term=s5").json()["view"]["repair"]
    kept = ops(signed_in, signed_in.get("/api/plan?term=s5").json()["version"], {"op": "dismiss_repair", "proposal_id": proposal["id"]}).json()
    assert kept["results"][0]["status"] == "applied" and kept["view"]["repair"] is None
    assert kept["view"]["timetable"]["section_ids"] == before["timetable"]["section_ids"]
    assert kept["view"]["can_undo"] == before["can_undo"]  # not a plan change: no history step
    assert signed_in.post("/api/plan/refresh?term=s5").json()["view"]["repair"] is None  # and it is not offered again
    asked = signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": False}).json()["result"]
    assert asked["status"] == "needs_confirmation" and practice in [i["ref"] for i in asked["issues"]]


def test_electives_of_a_slot_come_ranked_with_their_signals(signed_in, loader):
    ops(signed_in, 0, {"op": "set_preferences", "interests": ["ai_ml"]})
    view = signed_in.get("/api/plan/electives/INF3XX?term=s5").json()
    assert view["slot"] == "INF3XX" and view["ranked"][0]["code"] == "INF361"
    assert [s["name"] for s in view["ranked"][0]["signals"]][:1] == ["interest"]
    assert view["ranked"][0]["signals"][0]["params"] == {"tag": "ai_ml"}
    assert [f["code"] for f in view["unavailable"]] == ["INF380"] and view["unavailable"][0]["reason_code"] == "missing_prereq"
    assert signed_in.get("/api/plan/electives/NOPE?term=s5").status_code == 404


def test_wishes_set_through_the_plan_become_the_defaults_for_the_next_plan(signed_in, loader):
    ops(signed_in, 0, {"op": "set_preferences", "free_days": [{"day": "fri", "hard": True}],
                       "earliest_start": {"time": "10", "hard": True}})
    with SessionLocal() as db:
        account = db.scalars(select(Account)).one()
        assert account.preferences == {"earliest_start": "10:00", "free_days": ["fri"]}
    fresh = signed_in.get("/api/plan?term=s6").json()  # a new plan starts from them, as soft wishes
    assert fresh["preferences"]["free_days"] == [{"day": "fri", "hard": False}]
    assert fresh["preferences"]["earliest_start"] == {"time": "10:00", "hard": False}


def test_a_course_that_turns_in_progress_is_registered_without_a_history_step(signed_in, loader):
    ops(signed_in, 0, {"op": "choose_elective", "slot": "INF3XX", "code": "INF361"})
    signed_in.post("/api/plan/finalize?term=s5", json={"confirmed": True})
    before = signed_in.get("/api/plan?term=s5").json()
    steps = len(rows_where(SemesterPlanHistoryRow))
    loader.data = FixtureData(rows=[r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False})
                                    if r.code == "INF351" else r for r in sem5_rows()])
    after = signed_in.get("/api/plan?term=s5").json()
    assert sorted(after["registered"]["INF351"]) == sorted(i for i in before["timetable"]["section_ids"] if i.startswith("INF351"))
    assert after["version"] == before["version"] + 1 and len(rows_where(SemesterPlanHistoryRow)) == steps
    assert next(c for c in after["courses"] if c["code"] == "INF351")["status"] == "registered"
    assert after["final"]["outdated"] is False


def test_a_preview_plan_gets_its_timetable_once_the_registration_opens(signed_in, loader):
    closed = FixtureData(rows=graded_history() + [row("INF351", 5), row("MAT351", 5)])
    loader.data = closed
    first = signed_in.get("/api/plan?term=s5")
    assert first.status_code == 200 and first.json()["term"]["mode"] == "preview" and first.json()["timetable"] is None
    loader.data = FixtureData()  # the portal opened it
    opened = signed_in.get("/api/plan?term=s5").json()
    assert opened["term"]["mode"] == "live" and opened["timetable"]["section_ids"]
    assert opened["version"] == first.json()["version"] + 1


def test_a_preview_term_cannot_be_finalized_over_http(signed_in, loader):
    result = signed_in.post("/api/plan/finalize?term=s6", json={"confirmed": True}).json()["result"]
    assert result["status"] == "blocked" and [i["code"] for i in result["issues"]] == ["preview_term"]


def test_the_plan_belongs_to_its_account(client, loader):
    client.post("/api/auth/register", json={"email": "a@example.com", "password": "password123"})
    ops(client, 0, {"op": "add", "code": "INF271"})
    client.post("/api/auth/logout")
    client.post("/api/auth/register", json={"email": "b@example.com", "password": "password123"})
    other = client.get("/api/plan?term=s5").json()
    assert "INF271" not in [c["code"] for c in other["courses"]]
    assert len(rows_where(SemesterPlanRow)) == 2


def test_sections_of_a_course_of_the_plan_over_http(signed_in, loader):
    body = signed_in.get("/api/plan/sections/INF351?term=s5").json()
    assert body["code"] == "INF351" and len(body["bundles"]) == 3 and body["bundles"][0]["sections"][0]["slots"]
    assert signed_in.get("/api/plan/sections/INF372?term=s5").json()["bundles"]  # outside the plan too
    assert signed_in.get("/api/plan/sections/NOPE?term=s5").status_code == 404


def test_a_registered_section_that_stays_unknown_does_not_move_the_version(signed_in, loader):
    loader.data = FixtureData(rows=[r.model_copy(update={"in_progress": True, "grade": "IP", "choosable": False})
                                    if r.code == "INF351" else r for r in sem5_rows()])
    versions = {signed_in.get("/api/plan?term=s5").json()["version"] for _ in range(3)}
    assert len(versions) == 1
    view = signed_in.get("/api/plan?term=s5").json()
    assert "registered_section_unknown" in [i["code"] for i in view["issues"]]
    assert ops(signed_in, view["version"], {"op": "add", "code": "INF271"}).status_code == 200  # no spurious 409


def test_a_course_outside_the_plan_view_comes_with_verdict_and_sections(signed_in, loader):
    body = signed_in.get("/api/plan/courses/inf361?term=s5").json()
    assert (body["code"], body["in_plan"], body["eligible"], body["reason_code"]) == ("INF361", False, True, "open")
    assert body["sections"]["bundles"] and [p["code"] for p in body["requires"]] == ["INF201"]
    locked = signed_in.get("/api/plan/courses/INF380?term=s5").json()
    assert locked["eligible"] is False and [(p["code"]) for p in locked["missing"]] == ["INF999"]
    assert signed_in.get("/api/plan/courses/NOPE?term=s5").status_code == 404


def test_the_service_hands_out_its_context_and_records_who_acted(signed_in, loader):
    from bytan.db import SessionLocal
    from bytan.plan_service import PlanService
    ops(signed_in, 0, {"op": "choose_elective", "slot": "INF3XX", "code": "INF361"})
    alts = signed_in.post("/api/plan/alternatives?term=s5").json()
    other = next(a for a in alts["alternatives"] if a["section_ids"] != alts["timetable"]["section_ids"])
    with SessionLocal() as db:
        account = db.scalars(select(Account)).one()
        service = PlanService(db, account, loader)
        assert service.context("s5").term.term_id == "s5"
        result = service.select("s5", other["id"], actor="assistant")
        assert result.view.last_step.actor == "assistant"
        assert [i.code for i in result.view.last_step.items] == ["select_alternative"]
        assert service.undo("s5", actor="assistant").view.can_undo is True
    assert [r.actor for r in rows_where(SemesterPlanHistoryRow)] == ["student"]
