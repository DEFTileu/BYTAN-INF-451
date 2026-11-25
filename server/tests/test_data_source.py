from datetime import timedelta

from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import select

from bytan import sdu_live
from bytan.catalog import Catalog, Student, catalog
from bytan.data_source import get_catalog, get_student
from bytan.db import AuthSession, SduSession, SessionLocal, now
from bytan.main import create_app
from tests.sdu_fake import sdu, sign_in, _fresh_cache  # noqa: F401  (fixtures)


def _probe():
    app = create_app()

    @app.get("/probe")
    def probe(cat: Catalog = Depends(get_catalog), student: Student = Depends(get_student)):
        return {
            "sections": sorted(cat.sections),
            "lecture": cat.section("INF351-01N") and cat.section("INF351-01N").model_dump(),
            "courses": sorted(cat.courses),
            "plan": student.study_plan,
            "passed": sorted(student.passed),
            "failed": sorted(student.failed),
            "in_progress": student.in_progress,
            "program": student.program,
            "year": student.year,
            "credit_limit": student.credit_limit,
        }

    return TestClient(app)


def _get(client, probe):
    token = client.cookies.get("bytan_access")
    return probe.get("/probe", headers={"Authorization": f"Bearer {token}"})


def test_email_account_reads_the_demo_catalog_without_touching_sdu(signed_in, sdu):
    body = _get(signed_in, _probe()).json()
    assert body["sections"] == sorted(catalog().sections)
    assert body["courses"] == sorted(catalog().courses)
    assert sdu.calls == []


def test_sdu_account_reads_live_sections_and_its_own_student(client, sdu):
    sign_in(client, sdu)
    sdu.calls.clear()
    response = _get(client, _probe())
    assert response.status_code == 200
    body = response.json()
    assert body["sections"] == ["CSC201-02N", "INF351-01N", "INF351-01P"]  # INF3XX is a placeholder, not a course
    assert body["courses"] == ["CSC201", "HUM105", "INF271", "INF281", "INF351", "MAT161"]
    assert body["plan"] == ["INF351", "CSC201"]
    assert body["passed"] == ["HUM105", "MAT161"] and body["failed"] == ["INF271"]  # in-progress INF281 is neither
    assert body["in_progress"] == ["INF281"]
    assert (body["program"], body["year"], body["credit_limit"]) == ("Information Systems", 2, 21)


def test_the_live_year_is_that_of_the_semester_in_progress_or_the_next_one():
    def row(code, semester, grade=None):
        return {"course_code": code, "semester": semester, "grade": grade, "passed": grade not in (None, "IP", "F")}

    closed = [row("MAT 101", 1, "A"), row("INF 102", 2, "B"), row("INF 201", 3, "B"), row("INF 211", 4, "C")]
    assert sdu_live._year([*closed, row("INF 351", 5)]) == 3  # August before year 3, not year 2
    assert sdu_live._year([*closed, row("INF 351", 5, "IP"), row("INF 471", 7, "A")]) == 3  # not 4 from a course passed ahead


def test_live_section_is_mapped_into_the_catalog_shape(client, sdu):
    sign_in(client, sdu)
    section = _get(client, _probe()).json()["lecture"]
    assert (section["kind"], section["number"], section["instructor"]) == ("lecture", "01", "S. Nurlan")
    assert (section["capacity"], section["enrolled"], section["seats_left"]) == (90, 61, 29)
    # two back-to-back periods become one slot, like the demo catalog
    assert [(s["weekday"], s["start"], s["end"]) for s in section["slots"]] == [("tue", "10:30", "12:20")]


def test_second_request_is_served_from_the_cache(client, sdu):
    sign_in(client, sdu)
    sdu.calls.clear()
    probe = _probe()
    assert _get(client, probe).status_code == 200
    first = len(sdu.calls)
    assert first > 0
    assert _get(client, probe).status_code == 200
    assert len(sdu.calls) == first


def test_rejected_sdu_token_ends_the_sdu_session(client, sdu):
    sign_in(client, sdu)
    sdu.reject = True
    response = _get(client, _probe())
    assert response.status_code == 401
    assert response.json()["error"] == "sdu_session_expired"
    with SessionLocal() as db:
        assert db.scalar(select(SduSession.id)) is None
    # the BYTAN session ended with it, so the frontend's redirect to /login does not loop
    assert client.get("/api/auth/me").status_code == 401
    cleared = response.headers.get_list("set-cookie")
    assert any(h.startswith("bytan_access=") and "Max-Age=0" in h for h in cleared)
    assert any(h.startswith("bytan_refresh=") and "Max-Age=0" in h for h in cleared)
    with SessionLocal() as db:
        assert db.scalar(select(AuthSession.revoked_at)) is not None


def test_expired_sdu_row_ends_the_sdu_session_without_calling_sdu(client, sdu):
    sign_in(client, sdu)
    with SessionLocal() as db:
        db.scalar(select(SduSession)).expires_at = now() - timedelta(seconds=1)
        db.commit()
    sdu.calls.clear()
    response = _get(client, _probe())
    assert response.json()["error"] == "sdu_session_expired"
    assert sdu.calls == []
    with SessionLocal() as db:
        assert db.scalar(select(SduSession.id)) is None


def test_sdu_account_without_a_session_row_never_falls_back_to_the_demo(client, sdu):
    sign_in(client, sdu)
    with SessionLocal() as db:
        db.delete(db.scalar(select(SduSession)))
        db.commit()
    assert _get(client, _probe()).json()["error"] == "sdu_session_expired"


def test_unreachable_sdu_is_a_502(client, sdu, monkeypatch):
    import httpx
    sign_in(client, sdu)
    sdu_live.clear_caches()

    def down(request):
        raise httpx.ConnectError("down")

    monkeypatch.setattr("bytan.sdu_platform.transport", httpx.MockTransport(down))
    response = _get(client, _probe())
    assert response.status_code == 502
    assert response.json()["error"] == "sdu_unavailable"
    with SessionLocal() as db:
        assert db.scalar(select(SduSession.id)) is not None  # a network error does not end the session
