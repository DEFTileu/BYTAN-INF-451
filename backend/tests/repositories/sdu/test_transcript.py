from __future__ import annotations

from typing import Any, Dict

from app.domain.models import CourseKind
from app.repositories.sdu.transcript import (
    build_student,
    normalize_course_code,
    parse_completed,
    parse_courses,
    parse_study_plan,
)


def test_normalize_course_code_strips_the_space():
    assert normalize_course_code("CSS 105") == "CSS105"
    assert normalize_course_code("INF271") == "INF271"


def test_parse_courses_drops_placeholder_electives(raw_transcript: Dict[str, Any]):
    courses = {c.code: c for c in parse_courses(raw_transcript["courses"])}

    # concrete, real courses are present, space-stripped
    assert "CSS105" in courses
    assert "MDE172" in courses
    # the placeholder elective slot ("INF 3XX") names no real course and is excluded
    assert "INF3XX" not in courses
    assert not any("X" in code and code not in ("INF381",) for code in courses if "XX" in code)


def test_parse_courses_maps_course_type_to_course_kind(raw_transcript: Dict[str, Any]):
    courses = {c.code: c for c in parse_courses(raw_transcript["courses"])}

    assert courses["CSS105"].kind == CourseKind.MANDATORY
    assert courses["MDE190"].kind == CourseKind.ELECTIVE


def test_parse_courses_keeps_credits_and_title_drops_ects_and_semester(
    raw_transcript: Dict[str, Any],
):
    courses = {c.code: c for c in parse_courses(raw_transcript["courses"])}

    css105 = courses["CSS105"]
    assert css105.title == "Fundamentals of Programming"
    assert css105.credits == 3
    # Course is a frozen dataclass with a fixed field set - ects/semester have no field to
    # land in, which is exactly the documented limitation (transcript.py module docstring).
    assert not hasattr(css105, "ects")
    assert not hasattr(css105, "semester")


def test_parse_completed_includes_passed_failed_and_in_progress(raw_transcript: Dict[str, Any]):
    completed = {c.code: c for c in parse_completed(raw_transcript["courses"])}

    assert completed["CSS105"].passed is True
    assert completed["CSS105"].grade == "A-"
    assert completed["INF271"].passed is False
    assert completed["INF271"].grade == "F"
    # "IP" (in progress) is itself a grade value and counts as an attempt record
    assert completed["INF381"].grade == "IP"
    assert completed["INF381"].passed is False


def test_parse_completed_excludes_rows_with_no_grade_yet(raw_transcript: Dict[str, Any]):
    completed_codes = {c.code for c in parse_completed(raw_transcript["courses"])}

    assert "MDE172" not in completed_codes  # grade is null
    assert "INF420" not in completed_codes  # grade is null


def test_parse_study_plan_includes_only_currently_actionable_concrete_courses(
    raw_transcript: Dict[str, Any],
):
    plan = parse_study_plan(raw_transcript["courses"])

    # MDE172 has no grade yet and a populated sections_action -> currently registerable
    assert "MDE172" in plan
    # INF 3XX has an elective_action but a placeholder code -> no real course to plan around
    assert "INF3XX" not in plan
    # INF420 has no grade and neither action populated -> not yet actionable
    assert "INF420" not in plan
    # already-graded courses are not part of the forward-looking study plan
    assert "CSS105" not in plan
    assert "INF381" not in plan  # "IP" already has a grade value


def test_build_student_assembles_completed_and_study_plan(raw_transcript: Dict[str, Any]):
    student = build_student(
        raw_transcript["courses"],
        student_id="student-deadbeef",
        program="Information Systems",
        year=3,
        credit_limit=21,
        interests=("Computer Science",),
    )

    assert student.id == "student-deadbeef"
    assert student.program == "Information Systems"
    assert student.year == 3
    assert student.credit_limit == 21
    assert student.interests == ("Computer Science",)
    assert "MDE172" in student.study_plan
    assert any(c.code == "CSS105" and c.passed for c in student.completed)
    assert any(c.code == "INF271" and not c.passed for c in student.completed)
