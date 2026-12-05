"""Admin feature toggle that switches every account (including SDU accounts) to demo data."""

from dataclasses import replace
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select

from bytan import security
from bytan.assistant.tools import TOOLS, Ctx
from bytan.catalog import Student, catalog, demo_student
from bytan.config import settings
from bytan.db import Account, ChatPlanRow, SemesterPlanRow, SessionLocal
from bytan.demo_v2 import load_demo
from bytan.main import app
from tests.conftest import ws_turn
from tests.sdu_fake import _fresh_cache, sdu, sign_in  # noqa: F401  (fixtures)
from tests.test_sdu_plan_routes import ROWS, _electives, _node, _option, _row, _sections

DEMO_DATA = "/api/admin/demo-data"


def _grant_admin(client: TestClient, monkeypatch) -> str:
    account_id = client.get("/api/auth/me").json()["id"]
    monkeypatch.setattr(security, "settings", lambda: replace(settings(), admin_account_ids=frozenset({account_id})))
    return account_id


@pytest.fixture
def sdu_student(client, sdu):
    sign_in(client, sdu)
    sdu.rows = ROWS
    sdu.sections = {
        "INF 351": {"courses": [_node("INF 351", "N", "2.10:30")]},
        "INF 361": {"courses": [_node("INF 361", "N", "1.09:30")]},
        "INF 362": {"courses": [_node("INF 362", "N", "3.11:30")]},
        "INF 371": {"courses": [_node("INF 371", "N", "4.13:30")]},
    }
    sdu.electives = {
        "INF 3XX": {
            "77": [_option("INF 361", "Machine Learning"), _option("INF 362", "Security")],
            "55": [_option("INF 371", "Compilers")],
        }
    }
    sdu.calls.clear()
    sdu.requests.clear()
    return client


@pytest.fixture
def email_admin(monkeypatch):
    client = TestClient(app)
    client.post("/api/auth/register", json={"email": "admin-toggle@example.com", "password": "password123"}).raise_for_status()
    _grant_admin(client, monkeypatch)
    return client


@pytest.mark.parametrize("method,body", [("GET", None), ("PUT", {"enabled": True})])
def test_demo_data_toggle_requires_session_and_admin_role(client, method, body):
    assert client.request(method, DEMO_DATA, json=body).status_code == 401
    client.post("/api/auth/register", json={"email": "student@example.com", "password": "password123"}).raise_for_status()
    assert client.request(method, DEMO_DATA, json=body).status_code == 403


@pytest.mark.parametrize("invalid", [{}, {"enabled": "true"}, {"enabled": 1}, {"enabled": True, "extra": False}])
def test_demo_data_toggle_rejects_invalid_payloads(email_admin, invalid):
    assert email_admin.put(DEMO_DATA, json=invalid).status_code == 422
    assert email_admin.get(DEMO_DATA).json() == {"enabled": False}


def test_demo_data_toggle_switches_sdu_account_across_endpoints_and_restores_real_state(sdu_student, email_admin, sdu):
    # Off by default: SDU account reads live SDU data.
    assert email_admin.get(DEMO_DATA).json() == {"enabled": False}
    live_me = sdu_student.get("/api/auth/me").json()
    assert live_me["source"] == "sdu" and live_me["demo_data"] is False

    # Build a real SDU semester plan and an isolated chat plan before toggling demo mode on.
    live_plan = sdu_student.get("/api/plan", params={"term": "s4"}).json()
    assert live_plan["term"]["source"] == "sdu"
    live_edit = sdu_student.post(
        "/api/plan/ops",
        params={"term": "s4"},
        json={"expected_version": live_plan["version"], "ops": [{"op": "choose_elective", "slot": "INF3XX", "code": "INF361"}]},
    ).json()
    assert live_edit["results"][0]["status"] == "applied"
    live_version = live_edit["view"]["version"]

    isolated_chat = sdu_student.post("/api/chats", json={"isolated_plan": True}).json()
    live_chat_plan = sdu_student.get(f"/api/planner/chats/{isolated_chat['id']}/plan", params={"term": "s4"}).json()
    assert live_chat_plan["term"]["source"] == "sdu"

    # Turn demo data ON for all accounts.
    assert email_admin.put(DEMO_DATA, json={"enabled": True}).json() == {"enabled": True}
    assert email_admin.get(DEMO_DATA).json() == {"enabled": True}

    # Even if SDU Platform rejects every token, the SDU account gets full demo data without calling SDU.
    sdu.calls.clear()
    sdu.requests.clear()
    sdu.reject = True

    seed = demo_student()
    demo_me = sdu_student.get("/api/auth/me").json()
    assert demo_me["source"] == "sdu"
    assert demo_me["demo_data"] is True
    assert (demo_me["program"], demo_me["year"], demo_me["credit_limit"]) == (
        seed["program"], seed["year"], seed["credit_limit"],
    )

    demo_profile = sdu_student.get("/api/me/profile").json()
    assert demo_profile["me"]["demo_data"] is True
    assert demo_profile["study_plan"] == seed["study_plan"]
    assert [r["code"] for r in demo_profile["transcript"]] == [r["code"] for r in seed["transcript"]]

    # Legacy catalog, v2 catalog, recommendations, plan check all serve demo data.
    assert {c["code"] for c in sdu_student.get("/api/courses").json()} == set(catalog().courses)
    assert sdu_student.get("/api/catalog").json()["program"] == load_demo().program
    assert sdu_student.get("/api/recommendations").status_code == 200
    assert sdu_student.post("/api/plan/check", json={"section_ids": ["INF351-01N"]}).status_code == 200

    # Semester planner and isolated chat planner serve demo_v2.json with source="demo".
    demo_terms = sdu_student.get("/api/terms").json()
    assert demo_terms["default_term_id"] == "s5"
    assert all(t["source"] == "demo" for t in demo_terms["terms"])

    demo_plan = sdu_student.get("/api/plan", params={"term": "s5"}).json()
    assert demo_plan["term"]["source"] == "demo"
    assert "INF351" in {c["code"] for c in demo_plan["courses"]}
    assert demo_plan["timetable"] is not None

    demo_edit = sdu_student.post(
        "/api/plan/ops",
        params={"term": "s5"},
        json={"expected_version": demo_plan["version"], "ops": [{"op": "remove", "code": "INF351"}]},
    ).json()
    assert demo_edit["results"][0]["status"] == "applied"

    demo_chat_plan = sdu_student.get(f"/api/planner/chats/{isolated_chat['id']}/plan", params={"term": "s5"}).json()
    assert demo_chat_plan["term"]["source"] == "demo"

    # Chat WebSocket uses demo data without calling SDU.
    legacy_chat = sdu_student.post("/api/chats", json={}).json()
    turn = ws_turn(sdu_student, legacy_chat["id"], {"text": "Tell me about MAT161"})
    assert any(event == "done" for event, _ in turn)

    # Zero SDU calls happened while demo data mode was enabled.
    assert sdu.calls == []
    assert sdu.requests == []

    # Account row in PostgreSQL was never mutated by demo mode.
    # Attempts to PATCH studies or PUT preferences while demo mode is on must not mutate the SDU row.
    with SessionLocal() as db:
        acc = db.get(Account, live_me["id"])
        acc.year = 1
        acc.credit_limit = 18
        acc.preferences = {"earliest_start": "09:30", "free_days": ["fri"]}
        db.commit()

    # Profile & planner use demo defaults (not real SDU year=1, credit_limit=18, or preferences).
    demo_profile2 = sdu_student.get("/api/me/profile").json()
    assert demo_profile2["preferences"] == {"earliest_start": None, "free_days": []}
    assert (demo_profile2["me"]["year"], demo_profile2["me"]["credit_limit"]) == (seed["year"], seed["credit_limit"])
    demo_plan2 = sdu_student.get("/api/plan", params={"term": "s5"}).json()
    assert demo_plan2["credit_limit"] == seed["credit_limit"]

    sdu_student.patch("/api/me", json={"program": "Hacked", "year": 6}).raise_for_status()
    sdu_student.put("/api/me/preferences", json={"earliest_start": "11:30", "free_days": ["mon"]}).raise_for_status()

    # v1 assistant tools see demo mode and do not mutate real SDU preferences.
    with SessionLocal() as db:
        acc = db.get(Account, live_me["id"])
        ctx = Ctx(account=acc, student=Student.demo(), cat=catalog(), db=db, demo_data=True, demo_override=True)
        ctx_out = TOOLS["get_student_context"].run(ctx)
        assert ctx_out.data["plan_status"] == "demo_draft_not_registered"
        avail_out = TOOLS["get_available_courses"].run(ctx)
        assert "INF351" in avail_out.data["codes"]
        TOOLS["update_preferences"].run(ctx, earliest_start="12:30", free_days=["tue"])

    # v2 planner WebSocket runs on demo_v2.json without calling SDU and sees demo year/credit_limit.
    v2_chat = sdu_student.post("/api/chats", json={"isolated_plan": True}).json()
    with sdu_student.websocket_connect(f"/api/planner/chats/{v2_chat['id']}/ws") as ws:
        ws.send_json({})
        assert ws.receive_json()["event"] == "ready"
        ws.send_json({"term_id": "s5", "action": {"question_id": "greeting", "option_ids": []}})
        events = []
        while True:
            frame = ws.receive_json()
            events.append(frame)
            if frame["event"] in ("done", "error"):
                break
    assert any(e["event"] == "done" for e in events)
    assert not any(e["event"] == "error" for e in events)
    assert sdu.calls == [] and sdu.requests == []

    with SessionLocal() as db:
        acc = db.get(Account, live_me["id"])
        assert (acc.program, acc.year, acc.credit_limit) == (live_me["program"], 1, 18)
        assert acc.preferences == {"earliest_start": "09:30", "free_days": ["fri"]}

    # Turn demo data OFF again: real SDU data and saved real SDU plans return intact.
    sdu.reject = False
    assert email_admin.put(DEMO_DATA, json={"enabled": False}).json() == {"enabled": False}

    restored_me = sdu_student.get("/api/auth/me").json()
    assert restored_me["demo_data"] is False
    assert (restored_me["program"], restored_me["year"], restored_me["credit_limit"]) == (live_me["program"], 1, 18)

    restored_plan = sdu_student.get("/api/plan", params={"term": "s4"}).json()
    assert restored_plan["term"]["source"] == "sdu"
    assert restored_plan["version"] == live_version
    assert [s["choice"] for s in restored_plan["slots"] if s["code"] == "INF3XX"] == ["INF361"]

    restored_chat_plan = sdu_student.get(f"/api/planner/chats/{isolated_chat['id']}/plan", params={"term": "s4"}).json()
    assert restored_chat_plan["term"]["source"] == "sdu"


def test_sdu_admin_catalog_switches_between_sdu_and_demo_courses(sdu_student, sdu, monkeypatch):
    _grant_admin(sdu_student, monkeypatch)
    live_codes = {c["code"] for c in sdu_student.get("/api/admin/courses").json()}
    assert "INF451" not in live_codes

    assert sdu_student.put(DEMO_DATA, json={"enabled": True}).json() == {"enabled": True}
    sdu.calls.clear()
    sdu.requests.clear()
    demo_codes = {c["code"] for c in sdu_student.get("/api/admin/courses").json()}
    assert "INF451" in demo_codes and "MAT351" in demo_codes
    assert sdu.calls == [] and sdu.requests == []


def test_same_term_live_and_demo_plans_coexist_in_admin_detail_and_downgrade_cleanly(sdu_student, email_admin, sdu):
    # Give the SDU student a live semester 5 (same term_id as demo_v2.json's default s5!).
    sdu.rows = [
        _row("MAT 161", "Calculus", 1, "B"),
        _row("INF 271", "PMIS", 2, "A"),
        _row("INF 281", "Running now", 4, "IP"),
        _row("INF 351", "Databases", 5, sections_action=_sections("INF 351")),
        _row("INF 3XX", "Technical elective", 5, course_type="elective", elective_action=_electives("INF 3XX", "77")),
    ]
    live_s5 = sdu_student.get("/api/plan", params={"term": "s5"}).json()
    assert live_s5["term"]["source"] == "sdu"

    # Toggle demo mode ON and open demo s5 for the same account.
    email_admin.put(DEMO_DATA, json={"enabled": True}).raise_for_status()
    demo_s5 = sdu_student.get("/api/plan", params={"term": "s5"}).json()
    assert demo_s5["term"]["source"] == "demo"

    # Admin user detail reports both s5 plans cleanly distinguished by `demo`.
    uid = sdu_student.get("/api/auth/me").json()["id"]
    detail = email_admin.get(f"/api/admin/users/{uid}").json()
    s5_plans = [p for p in detail["plans"] if p["term_id"] == "s5" and p["chat_id"] is None]
    assert sorted(p["demo"] for p in s5_plans) == [False, True]

    # Downgrade 0005 -> 0004 -> head must not hit a unique constraint violation on (account_id, 's5').
    server = Path(__file__).resolve().parents[1]
    cfg = Config(str(server / "alembic.ini"))
    cfg.set_main_option("script_location", str(server / "migrations"))
    command.downgrade(cfg, "0004")
    try:
        with SessionLocal() as db:
            assert len(db.scalars(select(ChatPlanRow.id)).all()) == 0
    finally:
        command.upgrade(cfg, "head")

    with SessionLocal() as db:
        remaining = db.scalars(select(SemesterPlanRow)).all()
        assert len(remaining) == 1 and remaining[0].term_id == "s5" and remaining[0].demo is False
