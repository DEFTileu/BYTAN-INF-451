"""The F0 recorder: anonymiser on a synthetic payload, and one run against the fake platform (never the real one)."""

import json
from urllib.parse import quote

import pytest

from bytan.scripts import record_sdu_fixtures as recorder
from tests.sdu_fake import TOKEN, sdu, _fresh_cache  # noqa: F401  (fixtures)

PERSONAL = {
    "student_id": "210101001", "fullname": "Aigerim Test Student", "email": "210101001@stu.sdu.edu.kz",
    "photo": "https://cdn.example/p/me.jpg", "photo_base64": "AAAA",
    "courses": [{
        "id": "1", "code": "INF 351", "course_name": "Databases", "section": "01", "type": "N", "did": "555",
        "teacher": {"id": 9, "full_name": "Sultan Nurlan", "full_name_en": "Sultan Nurlan", "level": "Prof"},
        "teacher_name": "sultan  NURLAN", "quota": 90, "stud_count": 61, "schedule": "2.10:30,2.11:30",
        "message": "Registered as Aigerim, mail me at me@stu.sdu.edu.kz", "grade": "A-", "user": "210101001",
        "labs": [{"id": "2", "type": "P", "teacher": {"id": None, "full_name": "Dana Kim"},
                  "teacher_name": "Dana Kim", "quota": 30, "stud_count": 29, "message": ""}],
        "note": "id 210101001 / https://cdn.example/x/face.png / dana@sdu.edu.kz"}],
}


def test_personal_fields_are_dropped_and_teachers_get_stable_pseudonyms():
    anon = recorder.Anonymizer()
    out = anon(PERSONAL)
    assert set(out) == {"courses"}
    lecture = out["courses"][0]
    assert lecture["teacher"] == {"id": None, "full_name": "Teacher 1", "full_name_en": None,
                                  "full_name_kz": None, "level": None}
    assert lecture["teacher_name"] == "Teacher 1"  # same person, however the case and spaces differ
    lab = lecture["labs"][0]
    assert lab["teacher"]["full_name"] == lab["teacher_name"] == "Teacher 2"
    assert "did" not in lecture and "user" not in lecture
    assert lecture["note"] == "id [id removed] / [photo removed] / [email removed]"
    assert lecture["message"] == "[message removed]" and lab["message"] == "" and anon.messages_removed == 1
    for kept in ("code", "course_name", "schedule", "quota", "stud_count", "grade", "section", "type"):
        assert lecture[kept] == PERSONAL["courses"][0][kept]
    text = json.dumps(out)
    for secret in ("Aigerim", "Sultan", "Dana", "210101001", "@", "cdn.example"):
        assert secret not in text


def test_the_input_is_not_changed_and_pseudonyms_continue_across_payloads():
    anon = recorder.Anonymizer()
    before = json.dumps(PERSONAL, sort_keys=True)
    anon(PERSONAL)
    assert json.dumps(PERSONAL, sort_keys=True) == before
    assert anon({"teacher_name": "Dana Kim"}) == {"teacher_name": "Teacher 2"}
    assert anon({"teacher_name": "New Person"}) == {"teacher_name": "Teacher 3"}
    assert anon({"teacher": None, "teacher_name": ""}) == {"teacher": None, "teacher_name": ""}


def _row(code, semester, **extra):
    return {"course_code": code, "course_name": code, "credits": 5, "course_type": "mandatory", "semester": semester,
            "grade": None, "passed": False, **extra}


def _sections_action(code):
    return {"endpoint": f"/api/courses/sections/{quote(code)}", "params": {"course_code": code, "prog_code": "10103"}}


def _lecture(code):
    return {"courses": [{"id": "1", "code": code, "section": "01", "type": "N", "teacher_name": "Sultan Nurlan",
                         "teacher": None, "quota": 30, "stud_count": 3, "schedule": "1.09:30", "labs": [],
                         "message": "hello"}]}


@pytest.fixture
def platform(sdu, monkeypatch):
    courses = [f"INF 40{n}" for n in range(7)]
    slots = [f"INF {n}XX" for n in range(1, 6)]
    sdu.rows = ([_row(c, 5, sections_action=_sections_action(c)) for c in courses]
                + [_row(s, 5, course_type="elective", elective_action={
                    "endpoint": f"/api/courses/electives/{quote(s)}", "params": {"elective_code": s}})
                   for s in slots])
    sdu.sections = {c: _lecture(c) for c in courses}
    sdu.electives = {s: [{"code": "CSC 101", "name": "Intro", "credits": "5", "ects": "8", "language": "English",
                          "available": True, "action": None}] for s in slots}
    monkeypatch.setenv("SDU_PLATFORM_BASE_URL", "https://sdu.test")
    monkeypatch.setenv("SDU_PLATFORM_TOKEN", TOKEN)
    sdu.requests.clear()
    return sdu


def test_a_run_records_the_list_up_to_3_slots_and_5_courses_with_refresh(platform, tmp_path, capsys):
    out = tmp_path / "rec"
    assert recorder.main([str(out)]) == 0
    names = sorted(p.name for p in out.iterdir())
    assert names == ["electives-1-INF1XX.json", "electives-2-INF2XX.json", "electives-3-INF3XX.json",
                     "sections-INF400.json", "sections-INF401.json", "sections-INF402.json",
                     "sections-INF403.json", "sections-INF404.json", "student-courses.json"]
    flags = {path: params.get("refresh") for path, params in platform.requests}
    assert flags["/api/student-courses"] == "true"
    assert all(flags[p] == "true" for p in flags if p.startswith("/api/courses/sections/"))
    assert all(flags[p] is None for p in flags if p.startswith("/api/courses/electives/"))
    recorded = json.loads((out / "sections-INF400.json").read_text())
    assert recorded["endpoint"] == "/api/courses/sections/INF%20400"
    assert recorded["params"] == {"prog_code": "10103", "refresh": "true"}
    lecture = recorded["response"]["courses"][0]
    assert lecture["teacher_name"] == "Teacher 1" and lecture["message"] == "[message removed]"
    assert lecture["quota"] == 30 and lecture["stud_count"] == 3
    shown = capsys.readouterr()
    assert TOKEN not in shown.out + shown.err


def test_the_default_directory_is_fixtures_sdu_recorded_and_ignored_by_git(platform, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    assert recorder.main([]) == 0
    assert (tmp_path / "fixtures/sdu-recorded/student-courses.json").exists()
    from pathlib import Path
    ignore = (Path(__file__).resolve().parents[2] / ".gitignore").read_text()
    assert "fixtures/sdu-recorded/" in ignore.splitlines()


def test_without_the_environment_nothing_is_fetched(platform, tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("SDU_PLATFORM_TOKEN")
    assert recorder.main([str(tmp_path / "rec")]) == 2
    monkeypatch.setenv("SDU_PLATFORM_TOKEN", TOKEN)
    monkeypatch.delenv("SDU_PLATFORM_BASE_URL")
    assert recorder.main([str(tmp_path / "rec")]) == 2
    assert platform.requests == [] and not (tmp_path / "rec").exists()
    assert TOKEN not in capsys.readouterr().err


def test_a_rejected_token_is_reported_without_the_token(platform, tmp_path, capsys):
    platform.reject = True
    assert recorder.main([str(tmp_path / "rec")]) == 1
    shown = capsys.readouterr()
    assert "rejected" in shown.err and TOKEN not in shown.out + shown.err


def test_a_number_that_looks_like_a_student_id_stops_the_write(platform, tmp_path):
    platform.rows = [_row("INF 400", 5, owner_ref=210101001, sections_action=_sections_action("INF 400"))]
    with pytest.raises(SystemExit):
        recorder.main([str(tmp_path / "rec")])
