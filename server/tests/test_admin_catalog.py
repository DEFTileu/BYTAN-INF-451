from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from bytan import security
from bytan.assistant.context import render_state
from bytan.assistant.tools_v2 import run_tool
from bytan.catalog import catalog
from bytan.config import settings
from bytan.db import SessionLocal
from bytan.main import app
from tests.assistant_v2 import make_ts
from tests.conftest import ws_turn


def grant(client, monkeypatch):
    account_id = client.get("/api/auth/me").json()["id"]
    monkeypatch.setattr(security, "settings", lambda: replace(settings(), admin_account_ids=frozenset({account_id})))


@pytest.fixture
def admin(signed_in, monkeypatch):
    grant(signed_in, monkeypatch)
    return signed_in


COURSES = "/api/admin/courses"
WINDOW = "/api/admin/registration-window"


@pytest.mark.parametrize("method,path,body", [
    ("GET", COURSES, None), ("PATCH", COURSES + "/INF351", {"credits": 9}),
    ("GET", WINDOW, None), ("PUT", WINDOW, {"is_open": False}),
])
def test_admin_operations_require_session_and_role(client, method, path, body):
    assert client.request(method, path, json=body).status_code == 401
    me = client.post("/api/auth/register", json={"email": "student@example.com", "password": "password123"}).json()
    assert me["is_admin"] is False
    assert client.patch("/api/me", json={"is_admin": True}).json()["is_admin"] is False
    assert client.request(method, path, json=body).status_code == 403


def test_partial_edits_reach_student_catalog_and_chat_without_altering_transcript_or_source(admin):
    student = TestClient(app)
    student.post("/api/auth/register", json={"email": "another@example.com", "password": "password123"})
    profile = student.get("/api/me/profile").json()
    original = student.get("/api/courses/MAT161").json()
    assert original["code"] == "MAT161" and original["title"] != "Applied calculus"
    assert admin.get("/api/me/profile").json()["me"]["is_admin"] is True
    patch = admin.patch(COURSES + "/MAT161", json={"title": " Applied calculus "})
    assert patch.status_code == 200 and patch.json()["title"] == "Applied calculus"
    assert admin.patch(COURSES + "/MAT161", json={"credits": 9}).json() == {
        "code": "MAT161", "title": "Applied calculus", "credits": 9}
    assert admin.get(COURSES, params={"q": "applied CALC"}).json() == [
        {"code": "MAT161", "title": "Applied calculus", "credits": 9}]
    assert student.get("/api/courses/MAT161").json() == {**original, "title": "Applied calculus", "credits": 9}
    assert student.get("/api/me/profile").json() == profile
    assert catalog().get("MAT161").title == original["title"]
    chat = student.post("/api/chats", json={}).json()
    turn = ws_turn(student, chat["id"], {"text": "Tell me about MAT161"})
    assert any(event == "card" and "Applied calculus" in str(card) for event, card in turn)


@pytest.mark.parametrize("invalid", [{}, {"title": "   "}, {"credits": -1}, {"credits": 100}, {"credits": None},
                                     {"credits": 2.5}, {"credits": True}, {"sections": []}, {"title": "t" * 201}])
def test_invalid_edits(admin, invalid):
    assert admin.patch(COURSES + "/INF351", json=invalid).status_code == 422


def test_unknown_course_and_invalid_window(admin):
    assert admin.patch(COURSES + "/UNKNOWNCODE", json={"title": "Course"}).status_code == 404
    assert admin.put(WINDOW, json={"is_open": "false"}).status_code == 422
    assert admin.get(WINDOW).json() == {"is_open": True}


def test_overrides_reach_planner_and_chat_without_changing_earned_credits(admin):
    with SessionLocal() as db:
        baseline = run_tool(make_ts(db), "get_academic_record", "{}").data
    for code in ("MAT101", "INF351", "INF361"):
        assert admin.patch(f"{COURSES}/{code}", json={"credits": 9, "title": f"Edited {code}"}).status_code == 200
    view = admin.get("/api/plan", params={"term": "s5"}).json()
    course = next(c for c in view["courses"] if c["code"] == "INF351")
    assert (course["title"], course["credits"]) == ("Edited INF351", 9)
    choices = admin.get("/api/plan/electives/INF3XX", params={"term": "s5"}).json()
    elective = next(c for c in choices["ranked"] + choices["unavailable"] if c["code"] == "INF361")
    assert (elective["title"], elective["credits"]) == ("Edited INF361", 9)
    with SessionLocal() as db:
        ts = make_ts(db)
        assert run_tool(ts, "get_academic_record", "{}").data == baseline
        assert "Edited INF351" in str(run_tool(ts, "get_course", '{"code":"INF351"}').data)
        assert run_tool(ts, "edit_plan", '{"electives":[{"slot":"INF3XX","code":"INF361"}]}').status == "ok"
        state = render_state(ts, ts.current_view(), [])
        line = next(line for line in state.splitlines() if "chosen INF361" in line)
        assert "slot requirement: 4 cr" in line and "chosen INF361 Edited INF361 · 9 cr" in line


def test_window_previews_and_restores_an_existing_plan(admin):
    original = admin.get("/api/plan", params={"term": "s5"}).json()
    assert original["term"]["mode"] == "live" and original["timetable"]
    assert admin.put(WINDOW, json={"is_open": False}).json() == {"is_open": False}
    assert all(t["mode"] == "preview" and not t["in_window"] for t in admin.get("/api/terms").json()["terms"])
    preview = admin.get("/api/plan", params={"term": "s5"}).json()
    assert preview["courses"] == original["courses"] and preview["timetable"] is None
    assert admin.put(WINDOW, json={"is_open": True}).status_code == 200
    reopened = admin.get("/api/plan", params={"term": "s5"}).json()
    assert reopened["timetable"] == original["timetable"] and reopened["version"] == original["version"]
    assert admin.get("/api/plan", params={"term": "s6"}).json()["term"]["mode"] == "preview"


def test_preview_edits_rebuild_the_timetable_on_reopen(admin):
    original = admin.get("/api/plan?term=s5").json()
    assert any(s.startswith("INF351-") for s in original["timetable"]["section_ids"])
    admin.put(WINDOW, json={"is_open": False}).raise_for_status()
    admin.post("/api/plan/ops?term=s5", json={
        "expected_version": original["version"], "ops": [{"op": "remove", "code": "INF351"}]}).raise_for_status()
    admin.put(WINDOW, json={"is_open": True}).raise_for_status()
    reopened = admin.get("/api/plan?term=s5").json()
    assert "INF351" in {c["code"] for c in reopened["excluded"]}
    assert not any(s.startswith("INF351-") for s in reopened["timetable"]["section_ids"])


def test_stale_live_controls_leave_the_saved_timetable_and_checklist_intact(admin):
    initial = admin.get("/api/plan?term=s5").json()
    saved_pin = "INF351-01N"
    admin.post("/api/plan/ops?term=s5", json={
        "expected_version": initial["version"], "ops": [{"op": "pin", "section_id": saved_pin}]}).raise_for_status()
    plan = admin.post("/api/plan/finalize?term=s5", json={"confirmed": True}).json()["view"]
    section = plan["final"]["rows"][0]["section_id"]
    admin.put("/api/plan/checklist?term=s5", json={"done": [section]}).raise_for_status()
    options = admin.post("/api/plan/alternatives?term=s5").json()["alternatives"]
    admin.put(WINDOW, json={"is_open": False}).raise_for_status()

    result = admin.post("/api/plan/select?term=s5", json={"alternative_id": options[-1]["id"]}).json()
    assert result["results"][0]["status"] == "rejected" and result["view"]["term"]["mode"] == "preview"
    assert admin.put("/api/plan/checklist?term=s5", json={"done": []}).json()["final"] is None
    stale = admin.post("/api/plan/ops?term=s5", json={"expected_version": plan["version"], "ops": [
        {"op": "unpin", "section_id": saved_pin}, {"op": "pin", "section_id": "INF351-03N"}]}).json()
    assert [r["reason"] for r in stale["results"]] == ["preview_term", "preview_term"]

    admin.put(WINDOW, json={"is_open": True}).raise_for_status()
    reopened = admin.get("/api/plan?term=s5").json()
    assert reopened["final"]["done"] == [section] and reopened["timetable"] == plan["timetable"]
    assert reopened["version"] == plan["version"]
    assert reopened["pins"] == [saved_pin] and not reopened["final"]["outdated"]
