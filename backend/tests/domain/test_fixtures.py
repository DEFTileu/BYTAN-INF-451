"""The committed fixture must stay internally consistent and free of personal data.

`fixtures/README.md` promises these properties; this is what keeps the promise true after someone
edits the JSON.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

FIXTURES = Path(__file__).resolve().parents[3] / "fixtures" / "synthetic"


def _load(name: str):
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def test_every_section_belongs_to_a_known_course():
    codes = {c["code"] for c in _load("courses")}

    unknown = {s["course_code"] for s in _load("sections")} - codes

    assert not unknown, f"sections reference courses that do not exist: {sorted(unknown)}"


def test_every_prerequisite_refers_to_a_known_course():
    codes = {c["code"] for c in _load("courses")}

    for rule in _load("prerequisites"):
        referenced = {rule["course_code"], *rule.get("requires", []), *rule.get("corequires", [])}
        assert referenced <= codes, f"unknown course in prerequisite rule {rule['course_code']}"


def test_enrolment_never_exceeds_capacity():
    for section in _load("sections"):
        assert section["enrolled"] <= section["capacity"], section["id"]


def test_section_ids_are_unique():
    ids = [s["id"] for s in _load("sections")]

    assert len(ids) == len(set(ids))


def test_every_slot_ends_after_it_starts():
    for section in _load("sections"):
        for slot in section["slots"]:
            assert slot["start"] < slot["end"], f"{section['id']} {slot}"


def test_student_ids_are_pseudonymous():
    """A real SDU student number is nine digits. None may appear in a committed fixture."""

    raw = (FIXTURES / "students.json").read_text(encoding="utf-8")

    assert not re.search(r"\b\d{9}\b", raw), "a nine-digit id looks like a real student number"
    for student in _load("students"):
        assert student["id"].startswith("student-")


def test_no_personal_names_or_contact_details_in_the_student_fixture():
    raw = (FIXTURES / "students.json").read_text(encoding="utf-8").lower()

    for forbidden in ("@", "name", "email", "phone", "passport"):
        assert forbidden not in raw, f"student fixture contains {forbidden!r}"
