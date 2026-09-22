"""End-to-end: raw transcript -> parse -> anonymize -> write -> load via FixtureRepository.

Confirms the adapter's output is schema-compatible with what the rest of the project actually
reads (``app.repositories.fixtures.FixtureRepository``), not just "looks right" by eye. The
sections/prerequisites side is out of scope for BYTAN-16 (see ``app/repositories/sdu/
sections.py``), so this test supplies empty-but-valid ``sections.json``/``prerequisites.json``
alongside the adapter's own output — exactly what a developer running the real CLI would need to
add by hand before the directory is a complete, loadable dataset.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

from app.repositories.fixtures import FixtureRepository
from app.repositories.sdu.anonymize import anonymize_student_id
from app.repositories.sdu.export import write_courses, write_students
from app.repositories.sdu.transcript import build_student, parse_courses


def test_adapter_output_loads_through_the_fixture_repository(
    tmp_path: Path, raw_transcript: Dict[str, Any]
):
    raw_rows = raw_transcript["courses"]
    courses = parse_courses(raw_rows)
    synthetic_id = anonymize_student_id("developer-own-account@sdu.edu")
    student = build_student(
        raw_rows,
        student_id=synthetic_id,
        program="Information Systems",
        year=3,
        credit_limit=21,
        interests=("Computer Science",),
    )

    write_courses(courses, tmp_path)
    write_students([student], tmp_path)
    # Not produced by the BYTAN-16 adapter yet (app/repositories/sdu/sections.py) - a real
    # export directory needs these added by hand before FixtureRepository can load it.
    (tmp_path / "sections.json").write_text("[]\n", encoding="utf-8")
    (tmp_path / "prerequisites.json").write_text("[]\n", encoding="utf-8")

    repository = FixtureRepository(directory=tmp_path)
    catalog = repository.catalog()
    loaded_student = repository.student(synthetic_id)

    assert "CSS105" in catalog.courses
    assert loaded_student.id == synthetic_id
    assert loaded_student.program == "Information Systems"
    assert "MDE172" in loaded_student.study_plan
    assert any(c.code == "CSS105" and c.passed for c in loaded_student.completed)


def test_written_student_fixture_never_contains_the_raw_reference(
    tmp_path: Path, raw_transcript: Dict[str, Any]
):
    raw_reference = "very.real.name@sdu.edu"
    raw_rows = raw_transcript["courses"]
    synthetic_id = anonymize_student_id(raw_reference)
    student = build_student(
        raw_rows,
        student_id=synthetic_id,
        program="Information Systems",
        year=3,
        credit_limit=21,
    )

    write_students([student], tmp_path)

    written = (tmp_path / "students.json").read_text(encoding="utf-8")
    assert raw_reference not in written
    assert "very.real.name" not in written

    payload = json.loads(written)
    assert payload[0]["id"] == synthetic_id
    assert payload[0]["id"].startswith("student-")
